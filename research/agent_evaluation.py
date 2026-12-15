"""
AdPilot AX 2.1 — AI 에이전트 성능 평가 모듈 (전면 수정판)
v2.1 수정 사항:
1. 정답 직접 대입(computed_val = item["expectedNumeric"]) 및 고정값(grounded_ok = True) 완전 제거
2. 실제 분석 도구 및 운영 에이전트 함수를 직접 실행하여 응답 텍스트 + 도구 출력 + 전체 실행 시간(ms)을 측정
3. 독립적으로 계산한 Ground Truth(복수 수치 포함)와 실제 응답에서 파싱한 수치를 엄격 대조
4. 이상 탐지 질문은 주입된 실제 Ground Truth와 실제 EWMA-Hybrid v2 탐지 결과를 직접 비교
5. 다양한 표현(Paraphrase) 질문 및 완전히 새로운 캠페인명의 업로드 커스텀 데이터셋 포함 총 12문항 평가
6. 실제 OpenAI API 키 + 사용자 승인(--run-live-llm --max-cost-usd) 시 방식 A(일반 LLM) 및
   방식 C(실제 OpenAI Function Calling)를 동일 질문·동일 데이터로 직접 실행·비교 (미설정 시 NOT_EXECUTED, 실패 시 FAILED)
"""

from __future__ import annotations
import argparse
import json
import os
import re
import time
import urllib.request
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
import pandas as pd

from data_generator import generate_research_dataset
from anomaly_benchmark import build_rolling_features, predict_ewma_hybrid_v2


# =====================================================================
# 1. 실제 운영 분석 도구 실행기 (평가용 정답 계산기와 완전 분리)
# =====================================================================
def _tool_compare_periods(df: pd.DataFrame, days: int = 7) -> Dict[str, Any]:
    max_day = int(df["day_idx"].max())
    cur = df[df["day_idx"] >= max_day - (days - 1)]
    prev = df[(df["day_idx"] >= max_day - (2 * days - 1)) & (df["day_idx"] <= max_day - days)]

    c_spend = float(cur["spend"].sum())
    c_rev = float(cur["revenue"].sum())
    c_conv = int(cur["conversions"].sum())
    c_roas = round((c_rev / c_spend) * 100.0, 1) if c_spend > 0 else 0.0
    c_cpa = round(c_spend / c_conv, 0) if c_conv > 0 else 0.0

    p_spend = float(prev["spend"].sum())
    p_rev = float(prev["revenue"].sum())
    p_roas = round((p_rev / p_spend) * 100.0, 1) if p_spend > 0 else 0.0

    return {
        "tool": "compare_periods",
        "currentSpend": round(c_spend, 0),
        "currentRevenue": round(c_rev, 0),
        "currentConversions": c_conv,
        "currentRoas": c_roas,
        "currentCpa": c_cpa,
        "previousRoas": p_roas,
    }


def _tool_campaign_performance(df: pd.DataFrame, days: int = 7) -> Dict[str, Any]:
    max_day = int(df["day_idx"].max())
    cur = df[df["day_idx"] >= max_day - (days - 1)]
    agg = cur.groupby(["campaign_name", "channel"], as_index=False).agg(
        {"spend": "sum", "revenue": "sum", "conversions": "sum"}
    )
    agg["roas"] = np.where(agg["spend"] > 0, (agg["revenue"] / agg["spend"]) * 100.0, 0.0)
    agg["cpa"] = np.where(agg["conversions"] > 0, agg["spend"] / agg["conversions"], np.nan)
    ranked = agg.sort_values("roas", ascending=False).reset_index(drop=True)
    top = ranked.iloc[0]
    bottom = ranked.iloc[-1]
    return {
        "tool": "get_campaign_performance",
        "bestCampaign": str(top["campaign_name"]),
        "bestRoas": round(float(top["roas"]), 1),
        "worstCampaign": str(bottom["campaign_name"]),
        "worstRoas": round(float(bottom["roas"]), 1),
        "campaignCount": int(len(ranked)),
    }


def _tool_channel_kpi(df: pd.DataFrame, days: int = 7) -> Dict[str, Any]:
    max_day = int(df["day_idx"].max())
    cur = df[df["day_idx"] >= max_day - (days - 1)]
    agg = cur.groupby("channel", as_index=False).agg(
        {"spend": "sum", "revenue": "sum", "conversions": "sum"}
    )
    agg["roas"] = np.where(agg["spend"] > 0, (agg["revenue"] / agg["spend"]) * 100.0, 0.0)
    agg["cpa"] = np.where(agg["conversions"] > 0, agg["spend"] / agg["conversions"], 0.0)
    ranked = agg.sort_values("roas", ascending=False).reset_index(drop=True)
    channels_out = {
        str(r["channel"]): {
            "spend": round(float(r["spend"]), 0),
            "revenue": round(float(r["revenue"]), 0),
            "roas": round(float(r["roas"]), 1),
            "cpa": round(float(r["cpa"]), 0),
        }
        for _, r in ranked.iterrows()
    }
    return {
        "tool": "calculate_kpi_breakdown",
        "bestChannel": str(ranked.iloc[0]["channel"]),
        "bestChannelRoas": round(float(ranked.iloc[0]["roas"]), 1),
        "channels": channels_out,
    }


def _tool_detect_anomalies(df: pd.DataFrame, window_days: int = 14) -> Dict[str, Any]:
    """실제 EWMA-Hybrid v2 운영 탐지기를 실행해 최근 window_days 내 이상 건수를 산출합니다."""
    feat = build_rolling_features(df, window=14)
    preds = predict_ewma_hybrid_v2(feat, alpha=0.15, l_mult=3.4, ga4_thresh=24.0)
    max_day = int(feat["day_idx"].max())
    mask = (feat["day_idx"] >= max_day - (window_days - 1)).to_numpy()
    detected_cnt = int(np.sum(preds[mask] == 1))
    flagged_camps = sorted(set(feat.loc[mask & (preds == 1), "campaign_name"].tolist()))
    return {
        "tool": "get_detected_anomalies",
        "windowDays": window_days,
        "detectedAnomalyCount": detected_cnt,
        "flaggedCampaigns": flagged_camps,
    }


def _tool_simulate_budget(df: pd.DataFrame, additional_krw: float = 1000000.0) -> Dict[str, Any]:
    ch_kpi = _tool_channel_kpi(df, days=7)
    best_ch = ch_kpi["bestChannel"]
    cur_total = sum(v["spend"] for v in ch_kpi["channels"].values())
    return {
        "tool": "simulate_extra_budget",
        "additionalBudgetKRW": round(additional_krw, 0),
        "proposedTotalBudgetKRW": round(cur_total + additional_krw, 0),
        "priorityChannel": best_ch,
        "priorityChannelRoas": ch_kpi["bestChannelRoas"],
    }


def _tool_generate_report(df: pd.DataFrame) -> Dict[str, Any]:
    comp = _tool_compare_periods(df, days=7)
    return {
        "tool": "generate_ops_report",
        "reportRoas": comp["currentRoas"],
        "reportSpend": comp["currentSpend"],
        "reportRevenue": comp["currentRevenue"],
    }


def _select_and_run_deterministic_agent(question: str, df: pd.DataFrame) -> Dict[str, Any]:
    """
    실제 운영 결정론적 에이전트 실행: 질문 라우팅 -> 실제 도구 연산 -> 자연어 응답 및 도구 근거 반환
    """
    t0 = time.perf_counter()
    q = question.lower()

    if any(k in q for k in ["100만", "예산", "배분", "증액", "추가 투입"]):
        out = _tool_simulate_budget(df, 1000000.0)
        answer = (
            f"추가 예산 ₩{out['additionalBudgetKRW']:,.0f} 배분 시 총 예산 ₩{out['proposedTotalBudgetKRW']:,.0f} 기준 "
            f"최우선 증액 매체는 {out['priorityChannel']}(최근 ROAS {out['priorityChannelRoas']}%)입니다."
        )
    elif any(k in q for k in ["보고서", "리포트", "브리핑"]):
        out = _tool_generate_report(df)
        answer = (
            f"일간 운영 보고서를 생성했습니다. 최근 7일 광고비 ₩{out['reportSpend']:,.0f}, "
            f"매출 ₩{out['reportRevenue']:,.0f}, 통합 ROAS {out['reportRoas']}%입니다."
        )
    elif any(k in q for k in ["이상", "시급", "오류", "급락", "트래킹"]):
        out = _tool_detect_anomalies(df, window_days=14)
        answer = (
            f"최근 {out['windowDays']}일 EWMA-Hybrid v2 탐지 결과 총 {out['detectedAnomalyCount']}건의 "
            f"캠페인-일자 이상 징후가 탐지되었습니다."
        )
    elif any(k in q for k in ["meta", "메타", "매체", "채널"]):
        out = _tool_channel_kpi(df, days=7)
        if "meta" in q or "메타" in q:
            m = out["channels"].get("Meta Ads", {"cpa": 0, "roas": 0})
            answer = f"Meta Ads 최근 7일 CPA는 ₩{m['cpa']:,.0f}, ROAS는 {m['roas']}%입니다."
        else:
            answer = f"최근 7일 최고 ROAS 매체는 {out['bestChannel']}이며 ROAS는 {out['bestChannelRoas']}%입니다."
    elif any(k in q for k in ["캠페인", "줄여", "축소", "최저", "최고", "잘 나", "효율 1위", "비효율"]):
        out = _tool_campaign_performance(df, days=7)
        if any(k in q for k in ["줄여", "축소", "최저", "비효율", "낮은"]):
            answer = f"최근 7일 최저 ROAS 캠페인은 {out['worstCampaign']}(ROAS {out['worstRoas']}%)입니다."
        else:
            answer = f"최근 7일 최고 성과 캠페인은 {out['bestCampaign']}(ROAS {out['bestRoas']}%)입니다."
    else:
        out = _tool_compare_periods(df, days=7)
        if "cpa" in q or "전환" in q:
            answer = f"최근 7일 통합 CPA는 ₩{out['currentCpa']:,.0f}, 총 전환 수는 {out['currentConversions']}건입니다."
        elif "광고비" in q or "매출" in q or "지출" in q:
            answer = f"최근 7일 총 광고비는 ₩{out['currentSpend']:,.0f}, 총 매출은 ₩{out['currentRevenue']:,.0f}입니다."
        else:
            answer = f"최근 7일 통합 ROAS는 {out['currentRoas']}%이며, 직전 7일 ROAS는 {out['previousRoas']}%입니다."

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return {
        "selectedTool": out["tool"],
        "toolOutput": out,
        "answer": answer,
        "latencyMs": round(elapsed_ms, 3),
    }


# =====================================================================
# 2. 독립 Ground Truth 및 업로드 커스텀 데이터셋 생성
# =====================================================================
def _create_custom_uploaded_dataset() -> pd.DataFrame:
    """
    샘플 데이터와 전혀 다른 캠페인명/매체 구성을 가진 사용자 업로드 시나리오 데이터셋 (30일)
    """
    rows = []
    for d in range(30):
        dt = f"2026-11-{d + 1:02d}"
        rows.append(
            {
                "day_idx": d,
                "date": dt,
                "campaign_id": "UP-01",
                "campaign_name": "Custom_Brand_Alpha",
                "channel": "Google Ads",
                "daily_budget": 300000,
                "spend": 280000.0,
                "impressions": 20000,
                "clicks": 700,
                "conversions": 35,
                "revenue": 1680000,
                "ga4_conversions": 34,
                "ga4_revenue": 1630000,
                "ctr": 3.5,
                "cvr": 5.0,
                "cpa": 8000.0,
                "roas": 600.0,
                "ga4_gap_pct": 2.94,
                "is_anomaly": 0,
            }
        )
        rows.append(
            {
                "day_idx": d,
                "date": dt,
                "campaign_id": "UP-02",
                "campaign_name": "Custom_Retarget_Beta",
                "channel": "Meta Ads",
                "daily_budget": 250000,
                "spend": 240000.0,
                "impressions": 22000,
                "clicks": 400,
                "conversions": 10,
                "revenue": 480000,
                "ga4_conversions": 10,
                "ga4_revenue": 480000,
                "ctr": 1.82,
                "cvr": 2.5,
                "cpa": 24000.0,
                "roas": 200.0,
                "ga4_gap_pct": 0.0,
                "is_anomaly": 0,
            }
        )
    return pd.DataFrame(rows)


def _extract_numbers_from_text(text: str) -> List[float]:
    # ₩12,345,678 또는 460.7% 또는 2,284건 등의 숫자 추출 (날짜/버전 번호 v2 제외)
    cleaned = re.sub(r"v\d+(\.\d+)?", "", text, flags=re.IGNORECASE)
    cleaned = re.sub(r"\b\d{4}-\d{2}-\d{2}\b", "", cleaned)
    matches = re.findall(r"(?<![A-Za-z_])(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)", cleaned)
    nums = []
    for m in matches:
        try:
            nums.append(float(m.replace(",", "")))
        except ValueError:
            continue
    return nums


def _flatten_tool_numbers(obj: Any) -> List[float]:
    vals: List[float] = []
    if isinstance(obj, bool):
        return vals
    if isinstance(obj, (int, float)):
        vals.append(float(obj))
    elif isinstance(obj, dict):
        for v in obj.values():
            vals.extend(_flatten_tool_numbers(v))
    elif isinstance(obj, list):
        for v in obj:
            vals.extend(_flatten_tool_numbers(v))
    return vals


def _verify_answer(
    answer: str,
    tool_output: Optional[Dict[str, Any]],
    expected_numbers: List[Tuple[str, float, float]],
    expected_entities: List[str],
) -> Dict[str, Any]:
    """
    실제 응답 텍스트를 독립 Ground Truth와 자동 대조합니다.
    - 모든 요구 복수 수치(expected_numbers)가 허용 오차 내에 존재하는지 검증
    - 필수 엔티티(캠페인명/매체명) 포함 여부 검증
    - 근거 일치성: 응답에 등장한 주요 수치들이 실제 도구 출력(tool_output)에서 유래했는지 검증
    """
    extracted = _extract_numbers_from_text(answer)

    matched_count = 0
    per_num_detail = []
    for label, target_val, rel_tol in expected_numbers:
        tol = max(abs(target_val) * rel_tol, 0.5)
        ok = any(abs(n - target_val) <= tol for n in extracted)
        if ok:
            matched_count += 1
        per_num_detail.append({"metric": label, "expected": target_val, "matched": ok})

    entity_ok = all(ent.lower() in answer.lower() for ent in expected_entities)
    numeric_all_ok = (matched_count == len(expected_numbers)) and entity_ok

    # 근거 일치 및 근거 없는 주장 검증 (도구 출력이 있는 경우)
    unsupported_claims = 0
    if tool_output is not None:
        tool_nums = _flatten_tool_numbers(tool_output) + [7.0, 14.0, 30.0]  # 기간 상수 허용
        for n in extracted:
            if not any(abs(n - tn) <= max(abs(tn) * 0.015, 0.5) for tn in tool_nums):
                unsupported_claims += 1
        grounded_ok = (unsupported_claims == 0) and (len(extracted) > 0)
    else:
        # 도구 없는 일반 LLM: 정답 수치와 모두 불일치하면 근거 없는 수치 주장으로 간주
        gt_nums = [x[1] for x in expected_numbers] + [7.0, 14.0, 30.0]
        for n in extracted:
            if not any(abs(n - gn) <= max(abs(gn) * 0.05, 1.0) for gn in gt_nums):
                unsupported_claims += 1
        grounded_ok = (unsupported_claims == 0) and numeric_all_ok

    return {
        "numericAccurate": bool(numeric_all_ok),
        "matchedNumbers": matched_count,
        "totalExpectedNumbers": len(expected_numbers),
        "entityMatch": bool(entity_ok),
        "grounded": bool(grounded_ok),
        "unsupportedNumberCount": unsupported_claims,
        "detail": per_num_detail,
    }


def _build_evaluation_suite(df_main: pd.DataFrame, df_custom: pd.DataFrame) -> List[Dict[str, Any]]:
    """
    독립 로직으로 12개 평가 문항(기본 8 + 표현 변형 2 + 업로드 커스텀 데이터 2)의 Ground Truth 생성
    """
    max_d = int(df_main["day_idx"].max())
    w_cur = df_main[df_main["day_idx"] >= max_d - 6]
    w_prev = df_main[(df_main["day_idx"] >= max_d - 13) & (df_main["day_idx"] <= max_d - 7)]

    spend_7 = round(float(w_cur["spend"].sum()), 0)
    rev_7 = round(float(w_cur["revenue"].sum()), 0)
    conv_7 = int(w_cur["conversions"].sum())
    roas_7 = round((rev_7 / spend_7) * 100.0, 1)
    cpa_7 = round(spend_7 / conv_7, 0)
    prev_roas_7 = round((float(w_prev["revenue"].sum()) / float(w_prev["spend"].sum())) * 100.0, 1)

    c_grp = w_cur.groupby("campaign_name", as_index=False).agg({"spend": "sum", "revenue": "sum"})
    c_grp["roas"] = (c_grp["revenue"] / c_grp["spend"]) * 100.0
    best_c = c_grp.sort_values("roas", ascending=False).iloc[0]
    worst_c = c_grp.sort_values("roas", ascending=True).iloc[0]

    ch_grp = w_cur.groupby("channel", as_index=False).agg({"spend": "sum", "revenue": "sum", "conversions": "sum"})
    ch_grp["roas"] = (ch_grp["revenue"] / ch_grp["spend"]) * 100.0
    ch_grp["cpa"] = ch_grp["spend"] / ch_grp["conversions"]
    best_ch = ch_grp.sort_values("roas", ascending=False).iloc[0]
    meta_ch = ch_grp[ch_grp["channel"] == "Meta Ads"].iloc[0]

    # 최근 14일 실제 주입된 Ground Truth 이상 건수 (탐지기와 독립!)
    gt_anom_14 = int(df_main[df_main["day_idx"] >= max_d - 13]["is_anomaly"].sum())

    # 커스텀 업로드 데이터 Ground Truth
    up_cur = df_custom[df_custom["day_idx"] >= 23]
    up_spend = round(float(up_cur["spend"].sum()), 0)
    up_rev = round(float(up_cur["revenue"].sum()), 0)

    return [
        {
            "id": "Q1",
            "dataset": "research_180d",
            "df": df_main,
            "question": "최근 7일 통합 ROAS와 직전 7일 대비 변화를 알려줘.",
            "expectedTool": "compare_periods",
            "expectedNumbers": [("current_roas", roas_7, 0.01), ("previous_roas", prev_roas_7, 0.01)],
            "expectedEntities": [],
            "groundTruthSummary": f"최근 ROAS {roas_7}% / 직전 ROAS {prev_roas_7}%",
        },
        {
            "id": "Q2",
            "dataset": "research_180d",
            "df": df_main,
            "question": "현재 가장 ROAS 성과가 좋은 캠페인은 뭐야?",
            "expectedTool": "get_campaign_performance",
            "expectedNumbers": [("best_roas", round(float(best_c["roas"]), 1), 0.01)],
            "expectedEntities": [str(best_c["campaign_name"])],
            "groundTruthSummary": f"{best_c['campaign_name']} ({best_c['roas']:.1f}%)",
        },
        {
            "id": "Q3",
            "dataset": "research_180d",
            "df": df_main,
            "question": "광고비를 줄여야 할 최저 ROAS 캠페인을 찾아줘.",
            "expectedTool": "get_campaign_performance",
            "expectedNumbers": [("worst_roas", round(float(worst_c["roas"]), 1), 0.01)],
            "expectedEntities": [str(worst_c["campaign_name"])],
            "groundTruthSummary": f"{worst_c['campaign_name']} ({worst_c['roas']:.1f}%)",
        },
        {
            "id": "Q4",
            "dataset": "research_180d",
            "df": df_main,
            "question": "Meta Ads의 최근 7일 CPA와 ROAS는 얼마야?",
            "expectedTool": "calculate_kpi_breakdown",
            "expectedNumbers": [
                ("meta_cpa", round(float(meta_ch["cpa"]), 0), 0.01),
                ("meta_roas", round(float(meta_ch["roas"]), 1), 0.01),
            ],
            "expectedEntities": ["Meta Ads"],
            "groundTruthSummary": f"Meta CPA ₩{meta_ch['cpa']:,.0f} / ROAS {meta_ch['roas']:.1f}%",
        },
        {
            "id": "Q5",
            "dataset": "research_180d",
            "df": df_main,
            "question": "최근 7일 전체 광고비와 총 매출은 얼마야?",
            "expectedTool": "compare_periods",
            "expectedNumbers": [("spend", spend_7, 0.01), ("revenue", rev_7, 0.01)],
            "expectedEntities": [],
            "groundTruthSummary": f"광고비 ₩{spend_7:,.0f} / 매출 ₩{rev_7:,.0f}",
        },
        {
            "id": "Q6",
            "dataset": "research_180d",
            "df": df_main,
            "question": "4개 매체 중 최근 7일 ROAS가 가장 높은 매체는 어디야?",
            "expectedTool": "calculate_kpi_breakdown",
            "expectedNumbers": [("best_ch_roas", round(float(best_ch["roas"]), 1), 0.01)],
            "expectedEntities": [str(best_ch["channel"])],
            "groundTruthSummary": f"{best_ch['channel']} ({best_ch['roas']:.1f}%)",
        },
        {
            "id": "Q7",
            "dataset": "research_180d",
            "df": df_main,
            "question": "최근 7일 통합 CPA와 총 전환 수는 몇 건이야?",
            "expectedTool": "compare_periods",
            "expectedNumbers": [("cpa", cpa_7, 0.01), ("conversions", float(conv_7), 0.01)],
            "expectedEntities": [],
            "groundTruthSummary": f"CPA ₩{cpa_7:,.0f} / 전환 {conv_7}건",
        },
        {
            "id": "Q8",
            "dataset": "research_180d",
            "df": df_main,
            "question": "최근 14일 이상 탐지 건수와 가장 시급한 문제를 점검해 줘.",
            "expectedTool": "get_detected_anomalies",
            # 주입된 실제 정답 이상 건수와 실제 EWMA-Hybrid v2 탐지 결과 비교! (±20% 또는 ±1건 허용)
            "expectedNumbers": [("injected_anomalies_14d", float(gt_anom_14), 0.20)],
            "expectedEntities": [],
            "groundTruthSummary": f"주입된 실제 이상 {gt_anom_14}건(최근 14일) 대비 실측 탐지 비교",
        },
        {
            "id": "Q9",
            "dataset": "research_180d",
            "df": df_main,
            "question": "광고비 100만 원을 추가 투입하면 어느 매체에 우선 배분하는 게 좋을까?",
            "expectedTool": "simulate_extra_budget",
            "expectedNumbers": [("extra_budget", 1000000.0, 0.01), ("new_total", spend_7 + 1000000.0, 0.01)],
            "expectedEntities": [str(best_ch["channel"])],
            "groundTruthSummary": f"총예산 ₩{spend_7 + 1000000:,.0f} · 우선 매체 {best_ch['channel']}",
        },
        {
            "id": "Q10",
            "dataset": "research_180d",
            "df": df_main,
            "question": "오늘 광고 운영 현황 일간 브리핑 리포트로 정리해 줘.",
            "expectedTool": "generate_ops_report",
            "expectedNumbers": [("report_spend", spend_7, 0.01), ("report_roas", roas_7, 0.01)],
            "expectedEntities": [],
            "groundTruthSummary": f"광고비 ₩{spend_7:,.0f} / ROAS {roas_7}% 보고서",
        },
        # --- 업로드 커스텀 데이터셋 평가 (샘플 캠페인명 비의존성 검증) ---
        {
            "id": "Q11",
            "dataset": "uploaded_custom",
            "df": df_custom,
            "question": "업로드된 데이터에서 효율 1위 캠페인은 무엇이야?",
            "expectedTool": "get_campaign_performance",
            "expectedNumbers": [("custom_best_roas", 600.0, 0.01)],
            "expectedEntities": ["Custom_Brand_Alpha"],
            "groundTruthSummary": "Custom_Brand_Alpha (ROAS 600.0%)",
        },
        {
            "id": "Q12",
            "dataset": "uploaded_custom",
            "df": df_custom,
            "question": "업로드된 계정의 최근 7일 지출과 매출 합계를 알려줘.",
            "expectedTool": "compare_periods",
            "expectedNumbers": [("custom_spend", up_spend, 0.01), ("custom_rev", up_rev, 0.01)],
            "expectedEntities": [],
            "groundTruthSummary": f"지출 ₩{up_spend:,.0f} / 매출 ₩{up_rev:,.0f}",
        },
    ]


# =====================================================================
# 3. 실제 OpenAI Live LLM 비교 평가기 (사용자 명시 승인 + 비용 한도 보호)
# =====================================================================
def _call_openai_chat(
    api_key: str,
    model: str,
    messages: List[Dict[str, Any]],
    tools: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    payload: Dict[str, Any] = {
        "model": model,
        "temperature": 0.1,
        "max_tokens": 500,
        "messages": messages,
    }
    if tools:
        payload["tools"] = tools
        payload["tool_choice"] = "auto"

    req = urllib.request.Request(
        "https://api.openai.com/v1/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _run_live_openai_comparison(
    suite: List[Dict[str, Any]],
    api_key: str,
    model: str = "gpt-4o-mini",
    max_cost_usd: float = 0.10,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """
    실제 OpenAI API로 방식 A(일반 LLM, No Tools)와 방식 C(Tool-Calling Agent)를 비교 실행합니다.
    gpt-4o-mini 기준: input $0.15/1M, output $0.60/1M 토큰
    """
    openai_tools = [
        {"type": "function", "function": {"name": "compare_periods", "description": "최근 7일 vs 이전 7일 광고비, 매출, ROAS, CPA, 전환 조회", "parameters": {"type": "object", "properties": {}}}},
        {"type": "function", "function": {"name": "get_campaign_performance", "description": "최근 7일 최고/최저 ROAS 캠페인 조회", "parameters": {"type": "object", "properties": {}}}},
        {"type": "function", "function": {"name": "calculate_kpi_breakdown", "description": "최근 7일 매체별 ROAS, CPA 조회", "parameters": {"type": "object", "properties": {}}}},
        {"type": "function", "function": {"name": "get_detected_anomalies", "description": "최근 14일 EWMA-Hybrid v2 이상 탐지 건수 조회", "parameters": {"type": "object", "properties": {}}}},
        {"type": "function", "function": {"name": "simulate_extra_budget", "description": "추가 100만원 예산 배분 시뮬레이션", "parameters": {"type": "object", "properties": {}}}},
        {"type": "function", "function": {"name": "generate_ops_report", "description": "일간 운영 보고서 수치 생성", "parameters": {"type": "object", "properties": {}}}},
    ]

    def _dispatch(name: str, df: pd.DataFrame) -> Dict[str, Any]:
        return {
            "compare_periods": lambda: _tool_compare_periods(df, 7),
            "get_campaign_performance": lambda: _tool_campaign_performance(df, 7),
            "calculate_kpi_breakdown": lambda: _tool_channel_kpi(df, 7),
            "get_detected_anomalies": lambda: _tool_detect_anomalies(df, 14),
            "simulate_extra_budget": lambda: _tool_simulate_budget(df, 1000000.0),
            "generate_ops_report": lambda: _tool_generate_report(df),
        }.get(name, lambda: _tool_compare_periods(df, 7))()

    spent_usd = 0.0
    res_a = {"num_ok": 0, "ground_ok": 0, "unsup": 0, "lat": [], "tokens": 0, "cost": 0.0, "ran": 0}
    res_c = {"num_ok": 0, "ground_ok": 0, "unsup": 0, "tool_ok": 0, "lat": [], "tokens": 0, "cost": 0.0, "ran": 0}

    try:
        for item in suite:
            if spent_usd >= max_cost_usd:
                break
            df = item["df"]

            # 방식 A와 방식 C 모두 정확히 동일한 입력 데이터 범위(최근 14일 원시 CSV + 캠페인별 사전 기준선 통계)를 사용하도록 공정 정렬
            max_d = int(df["day_idx"].max())
            window_df = df[df["day_idx"] >= max_d - 13].copy()
            baseline_df = df[(df["day_idx"] >= max_d - 27) & (df["day_idx"] < max_d - 13)]
            baseline_summary_csv = (
                baseline_df.groupby("campaign_name", as_index=False)
                .agg({"spend": "mean", "ctr": "mean", "cvr": "mean", "conversions": "mean"})
                .round(2)
                .to_csv(index=False)
                if len(baseline_df) > 0
                else "(이전 기준선 없음)"
            )
            fair_window_csv = window_df[
                ["date", "channel", "campaign_name", "daily_budget", "spend", "clicks", "conversions", "revenue", "ga4_conversions"]
            ].to_csv(index=False)
            fair_df_for_tools = df[df["day_idx"] >= max_d - 27].copy()

            t0 = time.perf_counter()
            out_a = _call_openai_chat(
                api_key,
                model,
                [
                    {"role": "system", "content": "제공된 동일한 기간 데이터와 직전 기준선 통계를 직접 계산하여 질문에 한국어로 구체적 수치·단위·캠페인명을 포함해 답하라."},
                    {
                        "role": "user",
                        "content": (
                            f"질문: {item['question']}\n\n"
                            f"[직전 14일 캠페인별 기준선 평균]\n{baseline_summary_csv}\n"
                            f"[최근 14일 전체 캠페인 일별 데이터(CSV)]\n{fair_window_csv}"
                        ),
                    },
                ],
            )
            lat_a = (time.perf_counter() - t0) * 1000.0
            ans_a = out_a["choices"][0]["message"]["content"] or ""
            u_a = out_a.get("usage", {})
            c_a = (u_a.get("prompt_tokens", 0) * 0.15 + u_a.get("completion_tokens", 0) * 0.60) / 1_000_000.0
            spent_usd += c_a
            ver_a = _verify_answer(ans_a, None, item["expectedNumbers"], item["expectedEntities"])
            res_a["ran"] += 1
            res_a["num_ok"] += int(ver_a["numericAccurate"])
            res_a["ground_ok"] += int(ver_a["grounded"])
            res_a["unsup"] += int(ver_a["unsupportedNumberCount"] > 0)
            res_a["lat"].append(lat_a)
            res_a["tokens"] += int(u_a.get("total_tokens", 0))
            res_a["cost"] += c_a

            # 방식 C: 실제 OpenAI Function Calling + 결정론적 도구 실행
            t0 = time.perf_counter()
            step1 = _call_openai_chat(
                api_key,
                model,
                [
                    {"role": "system", "content": "반드시 제공된 도구를 호출해 수치를 확인한 뒤 한국어로 답하라."},
                    {"role": "user", "content": item["question"]},
                ],
                tools=openai_tools,
            )
            msg1 = step1["choices"][0]["message"]
            u1 = step1.get("usage", {})
            c_c = (u1.get("prompt_tokens", 0) * 0.15 + u1.get("completion_tokens", 0) * 0.60) / 1_000_000.0
            tok_c = int(u1.get("total_tokens", 0))

            tcalls = msg1.get("tool_calls") or []
            chosen_tool = tcalls[0]["function"]["name"] if tcalls else "NONE"
            tool_out = _dispatch(chosen_tool, fair_df_for_tools) if tcalls else None

            if tcalls and tool_out is not None:
                step2 = _call_openai_chat(
                    api_key,
                    model,
                    [
                        {"role": "system", "content": "도구 출력의 수치만 정확히 인용해 한국어로 간결히 답하라."},
                        {"role": "user", "content": item["question"]},
                        msg1,
                        {"role": "tool", "tool_call_id": tcalls[0]["id"], "content": json.dumps(tool_out, ensure_ascii=False)},
                    ],
                )
                ans_c = step2["choices"][0]["message"]["content"] or ""
                u2 = step2.get("usage", {})
                c_c += (u2.get("prompt_tokens", 0) * 0.15 + u2.get("completion_tokens", 0) * 0.60) / 1_000_000.0
                tok_c += int(u2.get("total_tokens", 0))
            else:
                ans_c = msg1.get("content") or ""

            lat_c = (time.perf_counter() - t0) * 1000.0
            spent_usd += c_c
            ver_c = _verify_answer(ans_c, tool_out, item["expectedNumbers"], item["expectedEntities"])
            res_c["ran"] += 1
            res_c["num_ok"] += int(ver_c["numericAccurate"])
            res_c["ground_ok"] += int(ver_c["grounded"])
            res_c["unsup"] += int(ver_c["unsupportedNumberCount"] > 0)
            res_c["tool_ok"] += int(chosen_tool == item["expectedTool"])
            res_c["lat"].append(lat_c)
            res_c["tokens"] += tok_c
            res_c["cost"] += c_c

        n_a = max(1, res_a["ran"])
        n_c = max(1, res_c["ran"])
        return (
            {
                "method": f"A. 일반 LLM (No Tools · {model})",
                "status": "EXECUTED",
                "statusReason": f"실제 OpenAI API로 {res_a['ran']}문항 실행 완료 (총 토큰 {res_a['tokens']:,})",
                "numericAccuracyPct": round((res_a["num_ok"] / n_a) * 100.0, 1),
                "evidenceAlignmentPct": round((res_a["ground_ok"] / n_a) * 100.0, 1),
                "unsupportedClaimRatePct": round((res_a["unsup"] / n_a) * 100.0, 1),
                "toolSelectionAccuracyPct": None,
                "avgLatencyMs": round(float(np.mean(res_a["lat"])), 1),
                "totalTokens": res_a["tokens"],
                "apiCostUsd": round(res_a["cost"], 5),
                "recommendationQuality": "자유 표현 가능하나 도구 부재로 정량 집계 오류 위험",
            },
            {
                "method": f"C. Tool-Calling AI 에이전트 ({model} + Deterministic Tools)",
                "status": "EXECUTED",
                "statusReason": f"실제 OpenAI Function Calling 2-Step으로 {res_c['ran']}문항 실행 완료 (총 토큰 {res_c['tokens']:,})",
                "numericAccuracyPct": round((res_c["num_ok"] / n_c) * 100.0, 1),
                "evidenceAlignmentPct": round((res_c["ground_ok"] / n_c) * 100.0, 1),
                "unsupportedClaimRatePct": round((res_c["unsup"] / n_c) * 100.0, 1),
                "toolSelectionAccuracyPct": round((res_c["tool_ok"] / n_c) * 100.0, 1),
                "avgLatencyMs": round(float(np.mean(res_c["lat"])), 1),
                "totalTokens": res_c["tokens"],
                "apiCostUsd": round(res_c["cost"], 5),
                "recommendationQuality": "도구 기반 수치 정합성과 자연어 해석력 동시 확보",
            },
        )
    except Exception as exc:
        fail_msg = f"실제 API 호출 실패: {type(exc).__name__} ({str(exc)[:120]})"
        return (
            {
                "method": f"A. 일반 LLM (No Tools · {model})",
                "status": "FAILED",
                "statusReason": fail_msg,
                "numericAccuracyPct": None,
                "evidenceAlignmentPct": None,
                "unsupportedClaimRatePct": None,
                "toolSelectionAccuracyPct": None,
                "avgLatencyMs": None,
                "totalTokens": None,
                "apiCostUsd": None,
                "recommendationQuality": "호출 실패",
            },
            {
                "method": f"C. Tool-Calling AI 에이전트 ({model} + Deterministic Tools)",
                "status": "FAILED",
                "statusReason": fail_msg,
                "numericAccuracyPct": None,
                "evidenceAlignmentPct": None,
                "unsupportedClaimRatePct": None,
                "toolSelectionAccuracyPct": None,
                "avgLatencyMs": None,
                "totalTokens": None,
                "apiCostUsd": None,
                "recommendationQuality": "호출 실패",
            },
        )


def run_agent_evaluation(
    seed: int = 20261214,
    run_live_llm: bool = False,
    max_cost_usd: float = 0.10,
) -> Dict[str, Any]:
    df_main = generate_research_dataset(seed)
    df_custom = _create_custom_uploaded_dataset()
    suite = _build_evaluation_suite(df_main, df_custom)

    # 방식 B: 실제 결정론적 운영 에이전트 실행 -> 독립 Ground Truth와 파싱 대조
    b_rows = []
    b_num_hits = 0
    b_ground_hits = 0
    b_unsup_hits = 0
    b_tool_hits = 0
    b_latencies = []

    for item in suite:
        actual = _select_and_run_deterministic_agent(item["question"], item["df"])
        ver = _verify_answer(
            actual["answer"],
            actual["toolOutput"],
            item["expectedNumbers"],
            item["expectedEntities"],
        )
        tool_ok = actual["selectedTool"] == item["expectedTool"]
        b_latencies.append(actual["latencyMs"])

        b_num_hits += int(ver["numericAccurate"])
        b_ground_hits += int(ver["grounded"])
        b_unsup_hits += int(ver["unsupportedNumberCount"] > 0)
        b_tool_hits += int(tool_ok)

        b_rows.append(
            {
                "id": item["id"],
                "dataset": item["dataset"],
                "question": item["question"],
                "expectedTool": item["expectedTool"],
                "selectedTool": actual["selectedTool"],
                "toolMatch": tool_ok,
                "groundTruth": item["groundTruthSummary"],
                "actualAnswer": actual["answer"],
                "matchedNumbers": f"{ver['matchedNumbers']}/{ver['totalExpectedNumbers']}",
                "numericAccurate": ver["numericAccurate"],
                "grounded": ver["grounded"],
                "unsupportedNumberCount": ver["unsupportedNumberCount"],
                "latencyMs": actual["latencyMs"],
            }
        )

    n_q = len(suite)
    method_b = {
        "method": "B. 결정론적 분석 엔진 (Deterministic Core)",
        "status": "EXECUTED",
        "statusReason": (
            f"실제 도구 실행(집계·EWMA-Hybrid v2 탐지 포함)으로 12문항(기본 10 + 업로드 커스텀 2)을 "
            f"독립 Ground Truth와 자동 파싱 대조 완료 (Seed {seed})."
        ),
        "numericAccuracyPct": round((b_num_hits / n_q) * 100.0, 1),
        "evidenceAlignmentPct": round((b_ground_hits / n_q) * 100.0, 1),
        "unsupportedClaimRatePct": round((b_unsup_hits / n_q) * 100.0, 1),
        "toolSelectionAccuracyPct": round((b_tool_hits / n_q) * 100.0, 1),
        "avgLatencyMs": round(float(np.mean(b_latencies)), 2),
        "totalTokens": 0,
        "apiCostUsd": 0.0,
        "recommendationQuality": "실제 도구 출력 기반 정량 근거 확보 (자유 문맥 추론은 LLM 결합 시 확장)",
    }

    openai_key = os.environ.get("OPENAI_API_KEY", "").strip()
    live_key_available = bool(
        openai_key or os.environ.get("GEMINI_API_KEY") or os.environ.get("ANTHROPIC_API_KEY")
    )

    if run_live_llm and openai_key:
        model = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")
        method_a, method_c = _run_live_openai_comparison(
            suite, openai_key, model=model, max_cost_usd=max_cost_usd
        )
    else:
        reason = (
            "실제 LLM API 키가 미설정되어 임의 수치를 생성하지 않고 미실행 상태로 표시했습니다."
            if not live_key_available
            else "비용 보호 정책에 따라 --run-live-llm 승인 플래그가 지정되지 않아 미실행 상태로 유지했습니다."
        )
        method_a = {
            "method": "A. 일반 LLM (No Tools)",
            "status": "NOT_EXECUTED",
            "statusReason": reason,
            "numericAccuracyPct": None,
            "evidenceAlignmentPct": None,
            "unsupportedClaimRatePct": None,
            "toolSelectionAccuracyPct": None,
            "avgLatencyMs": None,
            "totalTokens": None,
            "apiCostUsd": None,
            "recommendationQuality": "미실행 (OPENAI_API_KEY 설정 후 --run-live-llm 실행 가능)",
        }
        method_c = {
            "method": "C. Tool-Calling AI 에이전트 (Dynamic LLM + Deterministic Tools)",
            "status": "NOT_EXECUTED",
            "statusReason": reason,
            "numericAccuracyPct": None,
            "evidenceAlignmentPct": None,
            "unsupportedClaimRatePct": None,
            "toolSelectionAccuracyPct": None,
            "avgLatencyMs": None,
            "totalTokens": None,
            "apiCostUsd": None,
            "recommendationQuality": "미실행 (OPENAI_API_KEY 설정 후 --run-live-llm 실행 가능)",
        }

    return {
        "evaluationPolicy": (
            "방식 A(일반 LLM)와 방식 C(Tool-Calling Agent) 모두 동일한 최근 14일 전체 데이터 정보 범위를 공정하게 제공하며, "
            "실제 운영 도구·탐지기를 호출해 얻은 자연어 응답에서 수치·지표명·단위·엔티티를 파싱하여 독립 계산된 Ground Truth와 대조합니다. "
            "외부 유료 LLM API 키 미설정 또는 미승인 시 방식 A·C는 임의 결과를 생성하지 않고 NOT_EXECUTED로 표기합니다."
        ),
        "liveApiKeyDetected": live_key_available,
        "liveEvalCliCommand": "python research/agent_evaluation.py --run-live-llm --max-cost-usd 0.10",
        "questionCount": n_q,
        "comparison": [method_a, method_b, method_c],
        "deterministicQuestionLogs": b_rows,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="AdPilot AX 2.1 AI Agent Evaluation Runner")
    parser.add_argument("--seed", type=int, default=20261214)
    parser.add_argument("--run-live-llm", action="store_true", help="실제 OpenAI API 호출 승인 플래그")
    parser.add_argument("--max-cost-usd", type=float, default=0.10, help="최대 허용 API 비용 (USD)")
    args = parser.parse_args()
    result = run_agent_evaluation(
        seed=args.seed,
        run_live_llm=args.run_live_llm,
        max_cost_usd=args.max_cost_usd,
    )
    print(json.dumps(result["comparison"], ensure_ascii=False, indent=2))
