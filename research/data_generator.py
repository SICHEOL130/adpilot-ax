"""
AdPilot AX 2.0 — 다중 시드(Multi-Seed) 180일 확장 광고 시계열 데이터 생성기
- 정상적인 추세(Trend), 요일/월초 계절성(Seasonality), 이분산 노이즈 포함
- 약/중/강(mild, moderate, severe) 다양한 강도의 6종 이상 시나리오 주입
- 시간순 3분할(Train: 1~90일 / Validation: 91~135일 / Holdout Test: 136~180일)으로 데이터 누수 원천 차단
"""

from __future__ import annotations
import hashlib
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Dict, List, Tuple
import numpy as np
import pandas as pd

RESEARCH_SEEDS = [20261214, 20261215, 20261216, 20261217, 20261218]
INDEPENDENT_HOLDOUT_SEEDS = [20261219, 20261220, 20261221]
TOTAL_DAYS = 180
TRAIN_END_DAY = 90        # day_idx 0..89
VAL_END_DAY = 135         # day_idx 90..134
TEST_END_DAY = 180        # day_idx 135..179

ANOMALY_TYPES = [
    "SPEND_SPIKE",
    "CTR_DROP",
    "CPA_RISE",
    "CONVERSION_DROP_ZERO",
    "ABNORMAL_CLICK_CVR",
    "GA4_DISCREPANCY",
]

CAMPAIGN_PROFILES = [
    # (campaign_id, campaign_name, channel, daily_budget, base_cpm, base_ctr, base_cvr, aov, target_roas, target_cpa, trend_slope)
    ("CMP-GOOGLE-01", "Google_브랜드검색_핵심키워드", "Google Ads", 650000, 39000, 0.068, 0.056, 82000, 450, 16000, 0.0005),
    ("CMP-GOOGLE-02", "Google_PMax_신규유입_겨울시즌", "Google Ads", 800000, 16800, 0.021, 0.030, 94000, 340, 26000, 0.0008),
    ("CMP-META-01", "Meta_ASC_베스트셀러_전환", "Meta Ads", 1100000, 19200, 0.024, 0.041, 76000, 380, 21000, 0.0006),
    ("CMP-META-02", "Meta_리타겟팅_장바구니이탈", "Meta Ads", 500000, 26500, 0.029, 0.052, 78000, 420, 18500, -0.0003),
    ("CMP-META-03", "Meta_신제품런칭_영상트래픽", "Meta Ads", 450000, 13200, 0.022, 0.026, 69000, 280, 26000, 0.0010),
    ("CMP-NAVER-01", "Naver_파워링크_카테고리핵심", "Naver Search", 750000, 54000, 0.051, 0.054, 86000, 420, 19000, 0.0003),
    ("CMP-NAVER-02", "Naver_쇼핑검색_주력SKU", "Naver Search", 600000, 31500, 0.036, 0.048, 74000, 400, 18000, 0.0004),
    ("CMP-KAKAO-01", "Kakao_비즈보드_리마케팅", "Kakao Moment", 420000, 12800, 0.017, 0.035, 72000, 320, 23000, -0.0002),
    ("CMP-KAKAO-02", "Kakao_디스플레이_연말프로모션", "Kakao Moment", 380000, 10200, 0.015, 0.029, 71000, 290, 24500, 0.0007),
]


def _schedule_anomalies(rng: np.random.Generator, start_day: int, end_day: int) -> Dict[Tuple[str, int], Tuple[str, str]]:
    """
    지정된 구간(Validation 또는 Holdout Test)에 6종 이상 유형과 3단계 강도(mild/moderate/severe)를
    비중복으로 무작위 배치합니다.
    """
    events: Dict[Tuple[str, int], Tuple[str, str]] = {}
    severities = ["mild", "moderate", "severe"]
    campaign_ids = [p[0] for p in CAMPAIGN_PROFILES]

    # 각 이상 유형별로 최소 2개 에피소드(2~3일 지속) 생성
    for a_type in ANOMALY_TYPES:
        for ep in range(2):
            cid = campaign_ids[int(rng.integers(0, len(campaign_ids)))]
            dur = int(rng.integers(2, 4))
            d0 = int(rng.integers(start_day + 2, end_day - dur - 1))
            sev = severities[(ep + int(rng.integers(0, 3))) % 3]
            for d in range(d0, d0 + dur):
                if (cid, d) not in events:
                    events[(cid, d)] = (a_type, sev)
    return events


def generate_research_dataset(seed: int = 20261214) -> pd.DataFrame:
    """
    단일 시드에 대한 180일 × 9개 캠페인 = 1,620 캠페인-일자 연구 데이터셋 생성.
    Train 구간(0..89)은 순수 정상 + 계절성/추세(약한 자연 변동 포함),
    Validation(90..134) 및 Holdout Test(135..179) 구간은 독립적으로 이상 에피소드 주입.
    """
    rng = np.random.default_rng(seed)
    start_date = date(2026, 6, 18)

    val_events = _schedule_anomalies(rng, TRAIN_END_DAY, VAL_END_DAY)
    test_events = _schedule_anomalies(rng, VAL_END_DAY, TEST_END_DAY)
    all_events = {**val_events, **test_events}

    # 캠페인별 예산 변동 계획(과거에 알려진 planned_daily_budget)
    rows: List[Dict] = []

    for day_idx in range(TOTAL_DAYS):
        cur_date = start_date + timedelta(days=day_idx)
        dow = cur_date.weekday()  # 0=Mon..6=Sun
        dom = cur_date.day

        # 현실적인 정상 계절성: 주말 상승, 월초 급여/프로모션 효과, 사인파 월간 주기
        weekend_mult = 1.11 if dow in (5, 6) else (0.96 if dow == 1 else 1.0)
        payday_mult = 1.08 if 1 <= dom <= 5 else 1.0
        seasonal_wave = 1.0 + 0.05 * np.sin(2.0 * np.pi * day_idx / 30.0)

        split = (
            "train"
            if day_idx < TRAIN_END_DAY
            else ("validation" if day_idx < VAL_END_DAY else "test")
        )

        for (cid, cname, ch, base_budget, base_cpm, base_ctr, base_cvr, base_aov, t_roas, t_cpa, slope) in CAMPAIGN_PROFILES:
            trend_mult = 1.0 + slope * day_idx
            # 계획 일예산: 프로세스 독립적인 SHA-256 결정론적 위상 사용 (Python hash() 무작위화 방지)
            stable_phase = int(hashlib.sha256(cid.encode("utf-8")).hexdigest()[:8], 16) % 5
            budget_plan_mult = 1.0 + 0.08 * np.sin(2.0 * np.pi * (day_idx // 7) / 12.0 + stable_phase)
            daily_budget = int(round(base_budget * budget_plan_mult / 1000.0) * 1000)

            # 정상 변동 노이즈 (현실적 변동성 부여)
            spend = daily_budget * (0.93 + rng.normal(0.0, 0.045)) * weekend_mult * payday_mult
            cpm = base_cpm * (1.0 + rng.normal(0.0, 0.055)) * (1.0 + 0.03 * (weekend_mult - 1.0))
            ctr = base_ctr * (1.0 + rng.normal(0.0, 0.065)) * seasonal_wave
            cvr = base_cvr * (1.0 + rng.normal(0.0, 0.075)) * trend_mult * payday_mult
            aov = base_aov * (1.0 + rng.normal(0.0, 0.045))

            ev = all_events.get((cid, day_idx))
            anomaly_type = "NONE"
            anomaly_severity = "none"
            is_anomaly = 0

            if ev is not None:
                anomaly_type, anomaly_severity = ev
                is_anomaly = 1
                # 강도별 배수 (mild는 탐지가 도전적, severe는 뚜렷함)
                sev_scale = {"mild": 1.0, "moderate": 1.35, "severe": 1.75}[anomaly_severity]

                if anomaly_type == "SPEND_SPIKE":
                    spend *= 1.0 + 0.38 * sev_scale  # +38% ~ +66%
                elif anomaly_type == "CTR_DROP":
                    ctr *= max(0.25, 1.0 - 0.28 * sev_scale)  # -28% ~ -49%
                elif anomaly_type == "CPA_RISE":
                    cpm *= 1.0 + 0.24 * sev_scale
                    cvr *= max(0.32, 1.0 - 0.26 * sev_scale)
                elif anomaly_type == "ABNORMAL_CLICK_CVR":
                    ctr *= 1.0 + 0.72 * sev_scale
                    cvr *= max(0.18, 1.0 - 0.42 * sev_scale)

            spend = max(50000.0, float(spend))
            cpm = max(3000.0, float(cpm))
            ctr = float(np.clip(ctr, 0.002, 0.25))
            cvr = float(np.clip(cvr, 0.002, 0.25))

            impressions = max(200, int(round((spend / cpm) * 1000.0)))
            clicks = max(5, int(round(impressions * ctr)))
            conversions = max(0, int(rng.poisson(max(0.5, clicks * cvr))))
            revenue = int(round(conversions * aov))

            # GA4 정상 관측 오차 (±6% 이내)
            ga4_ratio = float(np.clip(0.97 + rng.normal(0.0, 0.035), 0.85, 1.08))
            ga4_conversions = max(0, int(round(conversions * ga4_ratio)))
            ga4_revenue = int(round(revenue * ga4_ratio))

            if anomaly_type == "CONVERSION_DROP_ZERO":
                ga4_conversions = max(5, conversions)
                ga4_revenue = max(350000, revenue)
                conversions = 0
                revenue = 0
            elif anomaly_type == "GA4_DISCREPANCY":
                sev_gap = {"mild": 0.30, "moderate": 0.42, "severe": 0.55}[anomaly_severity]
                ga4_conversions = max(1, int(round(conversions * (1.0 - sev_gap))))
                ga4_revenue = int(round(revenue * (1.0 - sev_gap)))

            realized_ctr = (clicks / impressions) * 100.0 if impressions > 0 else 0.0
            realized_cpc = spend / clicks if clicks > 0 else 0.0
            realized_cvr = (conversions / clicks) * 100.0 if clicks > 0 else 0.0
            realized_cpa = spend / conversions if conversions > 0 else np.nan
            realized_roas = (revenue / spend) * 100.0 if spend > 0 else 0.0
            ga4_gap_pct = (
                ((conversions - ga4_conversions) / max(ga4_conversions, 1)) * 100.0
                if (conversions > 0 or ga4_conversions > 0)
                else 0.0
            )

            rows.append(
                {
                    "seed": seed,
                    "day_idx": day_idx,
                    "date": cur_date.isoformat(),
                    "split": split,
                    "dow": dow,
                    "is_weekend": int(dow in (5, 6)),
                    "is_payday_window": int(1 <= dom <= 5),
                    "campaign_id": cid,
                    "campaign_name": cname,
                    "channel": ch,
                    "daily_budget": daily_budget,
                    "spend": round(spend, 1),
                    "impressions": impressions,
                    "clicks": clicks,
                    "conversions": conversions,
                    "revenue": revenue,
                    "ga4_conversions": ga4_conversions,
                    "ga4_revenue": ga4_revenue,
                    "ctr": round(realized_ctr, 4),
                    "cpc": round(realized_cpc, 1),
                    "cvr": round(realized_cvr, 4),
                    "cpa": round(realized_cpa, 1) if not np.isnan(realized_cpa) else None,
                    "roas": round(realized_roas, 2),
                    "ga4_gap_pct": round(ga4_gap_pct, 2),
                    "target_roas": t_roas,
                    "target_cpa": t_cpa,
                    "is_anomaly": is_anomaly,
                    "anomaly_type": anomaly_type,
                    "anomaly_severity": anomaly_severity,
                }
            )

    return pd.DataFrame(rows)
