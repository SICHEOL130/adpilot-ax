"""
AdPilot AX 2.1 — 이상 탐지 6종 모델 비교 및 독립 Holdout 운영 모델 검증 모듈
비교 모델:
1. Z-Score (Rolling 14d)
2. IQR (Rolling 21d)
3. EWMA (강건 지수이동평균 제어 차트)
4. Isolation Forest (scikit-learn)
5. Legacy Hybrid v1 (Rolling Z-Score + 도메인 규칙)
6. EWMA-Hybrid v2 (강건 EWMA + 도메인 규칙 결합 — 연구 인사이트 기반 개선 모델)

독립 Holdout 검증:
- 기존 5개 시드(20261214~20261218)에서 Validation 튜닝 및 Test 평가 수행
- 튜닝에 일절 사용되지 않은 새로운 독립 Holdout 3개 시드(20261219~20261221)에서
  Legacy Hybrid v1 vs EWMA-Hybrid v2를 고정 파라미터로 독립 비교하여 운영 기본 모델을 선정
"""

from __future__ import annotations
import time
from typing import Dict, List
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

from data_generator import (
    ANOMALY_TYPES,
    INDEPENDENT_HOLDOUT_SEEDS,
    RESEARCH_SEEDS,
    generate_research_dataset,
)


def _compute_binary_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> Dict:
    tp = int(np.sum((y_true == 1) & (y_pred == 1)))
    fp = int(np.sum((y_true == 0) & (y_pred == 1)))
    tn = int(np.sum((y_true == 0) & (y_pred == 0)))
    fn = int(np.sum((y_true == 1) & (y_pred == 0)))

    precision = (tp / (tp + fp) * 100.0) if (tp + fp) > 0 else 0.0
    recall = (tp / (tp + fn) * 100.0) if (tp + fn) > 0 else 0.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
    fpr = (fp / (fp + tn) * 100.0) if (fp + tn) > 0 else 0.0

    return {
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "precision": round(precision, 2),
        "recall": round(recall, 2),
        "f1": round(f1, 2),
        "fpr": round(fpr, 2),
    }


def build_rolling_features(df: pd.DataFrame, window: int = 14) -> pd.DataFrame:
    out_parts = []
    for cid, grp in df.sort_values("day_idx").groupby("campaign_id", sort=False):
        g = grp.copy()
        cpa_filled = g["cpa"].fillna(g["cpa"].median() * 3.0)
        g["cpa_num"] = cpa_filled

        for col in ["spend", "ctr", "cvr", "cpa_num", "clicks", "ga4_gap_pct"]:
            shifted = g[col].shift(1)
            roll_mean = shifted.rolling(window, min_periods=7).mean()
            roll_std = shifted.rolling(window, min_periods=7).std().replace(0, np.nan)
            q1 = shifted.rolling(21, min_periods=10).quantile(0.25)
            q3 = shifted.rolling(21, min_periods=10).quantile(0.75)
            iqr = (q3 - q1).replace(0, np.nan)

            g[f"{col}_mean"] = roll_mean
            g[f"{col}_std"] = roll_std
            g[f"{col}_z"] = (g[col] - roll_mean) / roll_std
            g[f"{col}_q1"] = q1
            g[f"{col}_q3"] = q3
            g[f"{col}_iqr"] = iqr
            g[f"{col}_rel"] = (g[col] - roll_mean) / roll_mean.replace(0, np.nan)

        g["budget_util"] = g["spend"] / g["daily_budget"].replace(0, np.nan)
        out_parts.append(g)

    return pd.concat(out_parts, ignore_index=True).sort_values(["day_idx", "campaign_id"]).reset_index(drop=True)


def _predict_zscore(feat_df: pd.DataFrame, z_thresh: float) -> np.ndarray:
    cond = (
        (feat_df["spend_z"] >= z_thresh)
        | (feat_df["ctr_z"] <= -z_thresh)
        | (feat_df["cpa_num_z"] >= z_thresh)
        | (feat_df["cvr_z"] <= -z_thresh)
        | (feat_df["clicks_z"] >= z_thresh * 1.15)
        | (feat_df["ga4_gap_pct_z"].abs() >= z_thresh * 1.15)
    )
    return cond.fillna(False).astype(int).to_numpy()


def _predict_iqr(feat_df: pd.DataFrame, mult: float) -> np.ndarray:
    cond = (
        (feat_df["spend"] > feat_df["spend_q3"] + mult * feat_df["spend_iqr"])
        | (feat_df["ctr"] < feat_df["ctr_q1"] - mult * feat_df["ctr_iqr"])
        | (feat_df["cpa_num"] > feat_df["cpa_num_q3"] + mult * feat_df["cpa_num_iqr"])
        | (feat_df["cvr"] < feat_df["cvr_q1"] - mult * feat_df["cvr_iqr"])
        | (feat_df["ga4_gap_pct"].abs() > feat_df["ga4_gap_pct_q3"].abs() + mult * feat_df["ga4_gap_pct_iqr"])
    )
    return cond.fillna(False).astype(int).to_numpy()


def _predict_ewma(feat_df: pd.DataFrame, alpha: float, l_mult: float) -> np.ndarray:
    preds = np.zeros(len(feat_df), dtype=int)
    for cid, idx in feat_df.groupby("campaign_id").groups.items():
        sub = feat_df.loc[idx].sort_values("day_idx")
        sub_idx = sub.index.to_numpy()
        flags = np.zeros(len(sub), dtype=bool)

        for col, direction in [
            ("spend", "high"),
            ("ctr", "low"),
            ("cpa_num", "high"),
            ("cvr", "low"),
            ("ga4_gap_pct", "both"),
        ]:
            vals = sub[col].to_numpy(dtype=float)
            ewma = vals[0]
            ewm_var = np.var(vals[:14]) if len(vals) >= 14 else 1.0
            for t in range(1, len(vals)):
                sd = max(np.sqrt(ewm_var), 1e-6)
                if direction == "high":
                    is_out = (vals[t] - ewma) > l_mult * sd
                elif direction == "low":
                    is_out = (ewma - vals[t]) > l_mult * sd
                else:
                    is_out = abs(vals[t] - ewma) > l_mult * sd * 1.15

                if is_out and t >= 14:
                    flags[t] = True
                else:
                    diff = vals[t] - ewma
                    ewma = alpha * vals[t] + (1.0 - alpha) * ewma
                    ewm_var = (1.0 - alpha) * (ewm_var + alpha * diff * diff)

        preds[sub_idx] = flags.astype(int)
    return preds


def predict_hybrid_v1(feat_df: pd.DataFrame, z_thresh: float = 2.6, ga4_thresh: float = 24.0) -> np.ndarray:
    spend_spike = (feat_df["spend_rel"] >= 0.32) & (feat_df["spend_z"] >= z_thresh)
    ctr_drop = (feat_df["ctr_rel"] <= -0.24) & (feat_df["ctr_z"] <= -z_thresh)
    cpa_rise = (feat_df["cpa_num_rel"] >= 0.30) & (feat_df["cpa_num_z"] >= z_thresh)
    conv_zero = (feat_df["conversions"] == 0) & (feat_df["clicks"] >= 30) & (feat_df["ga4_conversions"] >= 3)
    ga4_gap = feat_df["ga4_gap_pct"].abs() >= ga4_thresh
    abnormal_click = (feat_df["clicks_rel"] >= 0.55) & (feat_df["cvr_rel"] <= -0.35)
    budget_over = feat_df["budget_util"] >= 1.28

    cond = spend_spike | ctr_drop | cpa_rise | conv_zero | ga4_gap | abnormal_click | budget_over
    return cond.fillna(False).astype(int).to_numpy()


def predict_ewma_hybrid_v2(
    feat_df: pd.DataFrame,
    alpha: float = 0.15,
    l_mult: float = 3.4,
    ga4_thresh: float = 24.0,
) -> np.ndarray:
    """
    개선 모델 (EWMA-Hybrid v2):
    - 강건 EWMA 제어 차트로 spend, ctr, cpa_num, cvr의 단변량 이상을 포착(기준선 오염 방지)
    - 도메인 핵심 규칙(전환 0건 누락, GA4 괴리, 복합 클릭 급증+CVR 급락, 일예산 초과 소진)을 결합
    """
    ewma_flags = np.zeros(len(feat_df), dtype=bool)
    for cid, idx in feat_df.groupby("campaign_id").groups.items():
        sub = feat_df.loc[idx].sort_values("day_idx")
        sub_idx = sub.index.to_numpy()
        flags = np.zeros(len(sub), dtype=bool)

        for col, direction, min_rel in [
            ("spend", "high", 0.25),
            ("ctr", "low", 0.20),
            ("cpa_num", "high", 0.24),
            ("cvr", "low", 0.25),
        ]:
            vals = sub[col].to_numpy(dtype=float)
            ewma = vals[0]
            ewm_var = np.var(vals[:14]) if len(vals) >= 14 else 1.0
            for t in range(1, len(vals)):
                sd = max(np.sqrt(ewm_var), 1e-6)
                rel = abs(vals[t] - ewma) / max(abs(ewma), 1e-6)
                if direction == "high":
                    is_out = (vals[t] - ewma) > l_mult * sd and rel >= min_rel
                else:
                    is_out = (ewma - vals[t]) > l_mult * sd and rel >= min_rel

                if is_out and t >= 14:
                    flags[t] = True
                else:
                    diff = vals[t] - ewma
                    ewma = alpha * vals[t] + (1.0 - alpha) * ewma
                    ewm_var = (1.0 - alpha) * (ewm_var + alpha * diff * diff)

        ewma_flags[sub_idx] = flags

    # 도메인 결합 규칙
    conv_zero = ((feat_df["conversions"] == 0) & (feat_df["clicks"] >= 30) & (feat_df["ga4_conversions"] >= 3)).fillna(False).to_numpy()
    ga4_gap = (feat_df["ga4_gap_pct"].abs() >= ga4_thresh).fillna(False).to_numpy()
    abnormal_click = ((feat_df["clicks_rel"] >= 0.50) & (feat_df["cvr_rel"] <= -0.32)).fillna(False).to_numpy()
    budget_over = (feat_df["budget_util"] >= 1.28).fillna(False).to_numpy()

    return (ewma_flags | conv_zero | ga4_gap | abnormal_click | budget_over).astype(int)


def run_anomaly_benchmark() -> Dict:
    model_names = [
        "Z-Score",
        "IQR",
        "EWMA",
        "Isolation Forest",
        "Legacy Hybrid v1 (Z-Score)",
        "EWMA-Hybrid v2 (Production)",
    ]
    per_seed_results: Dict[str, List[Dict]] = {m: [] for m in model_names}
    agg_cm: Dict[str, Dict[str, int]] = {m: {"tp": 0, "fp": 0, "tn": 0, "fn": 0} for m in model_names}
    by_type_hits: Dict[str, Dict[str, List[int]]] = {
        m: {t: [0, 0] for t in ANOMALY_TYPES} for m in model_names
    }
    by_sev_hits: Dict[str, Dict[str, List[int]]] = {
        m: {s: [0, 0] for s in ["mild", "moderate", "severe"]} for m in model_names
    }
    selected_params_log: Dict[str, List[Dict]] = {m: [] for m in model_names}
    timeline_series: List[Dict] = []

    if_feature_cols = [
        "spend_rel",
        "ctr_rel",
        "cvr_rel",
        "cpa_num_rel",
        "clicks_rel",
        "ga4_gap_pct",
        "budget_util",
    ]

    v1_tuned_params = []
    v2_tuned_params = []

    for seed_idx, seed in enumerate(RESEARCH_SEEDS):
        df = generate_research_dataset(seed)
        feat = build_rolling_features(df, window=14)

        train_mask = (feat["split"] == "train") & (feat["day_idx"] >= 21)
        val_mask = feat["split"] == "validation"
        test_mask = feat["split"] == "test"

        y_val = feat.loc[val_mask, "is_anomaly"].to_numpy()
        y_test = feat.loc[test_mask, "is_anomaly"].to_numpy()
        test_df = feat.loc[test_mask].reset_index(drop=True)

        # 1. Z-Score
        best_z, best_f1 = 2.6, -1.0
        for z in [2.0, 2.3, 2.6, 2.9, 3.2]:
            score = _compute_binary_metrics(y_val, _predict_zscore(feat.loc[val_mask], z))["f1"]
            if score > best_f1:
                best_f1, best_z = score, z
        t0 = time.perf_counter()
        p_test_z = _predict_zscore(feat.loc[test_mask], best_z)
        ms_z = (time.perf_counter() - t0) * 1000.0
        selected_params_log["Z-Score"].append({"seed": seed, "z_threshold": best_z})

        # 2. IQR
        best_iqr, best_f1 = 2.5, -1.0
        for m in [1.5, 2.0, 2.5, 3.0, 3.5]:
            score = _compute_binary_metrics(y_val, _predict_iqr(feat.loc[val_mask], m))["f1"]
            if score > best_f1:
                best_f1, best_iqr = score, m
        t0 = time.perf_counter()
        p_test_iqr = _predict_iqr(feat.loc[test_mask], best_iqr)
        ms_iqr = (time.perf_counter() - t0) * 1000.0
        selected_params_log["IQR"].append({"seed": seed, "iqr_multiplier": best_iqr})

        # 3. EWMA
        best_ewma, best_f1 = (0.15, 3.4), -1.0
        for alpha in [0.15, 0.25]:
            for l_mult in [2.6, 3.0, 3.4, 3.8]:
                p_all = _predict_ewma(feat, alpha, l_mult)
                score = _compute_binary_metrics(y_val, p_all[val_mask.to_numpy()])["f1"]
                if score > best_f1:
                    best_f1, best_ewma = score, (alpha, l_mult)
        t0 = time.perf_counter()
        p_test_ewma = _predict_ewma(feat, best_ewma[0], best_ewma[1])[test_mask.to_numpy()]
        ms_ewma = (time.perf_counter() - t0) * 1000.0
        selected_params_log["EWMA"].append({"seed": seed, "alpha": best_ewma[0], "L": best_ewma[1]})

        # 4. Isolation Forest
        X_train = feat.loc[train_mask, if_feature_cols].fillna(0.0).to_numpy()
        X_val = feat.loc[val_mask, if_feature_cols].fillna(0.0).to_numpy()
        X_test = feat.loc[test_mask, if_feature_cols].fillna(0.0).to_numpy()

        iso = IsolationForest(n_estimators=150, max_samples="auto", contamination=0.02, random_state=seed)
        t0 = time.perf_counter()
        iso.fit(X_train)
        val_scores = iso.decision_function(X_val)
        best_thr, best_f1 = 0.0, -1.0
        for q in np.linspace(0.02, 0.25, 24):
            thr = float(np.quantile(val_scores, q))
            score = _compute_binary_metrics(y_val, (val_scores < thr).astype(int))["f1"]
            if score > best_f1:
                best_f1, best_thr = score, thr
        p_test_if = (iso.decision_function(X_test) < best_thr).astype(int)
        ms_if = (time.perf_counter() - t0) * 1000.0
        selected_params_log["Isolation Forest"].append(
            {"seed": seed, "n_estimators": 150, "val_score_threshold": round(best_thr, 4)}
        )

        # 5. Legacy Hybrid v1 (Z-Score + Domain Rules)
        best_v1, best_f1 = (2.5, 24.0), -1.0
        for z in [1.9, 2.2, 2.5, 2.8]:
            for g in [22.0, 25.0, 28.0]:
                score = _compute_binary_metrics(y_val, predict_hybrid_v1(feat.loc[val_mask], z, g))["f1"]
                if score > best_f1:
                    best_f1, best_v1 = score, (z, g)
        t0 = time.perf_counter()
        p_test_v1 = predict_hybrid_v1(feat.loc[test_mask], best_v1[0], best_v1[1])
        ms_v1 = (time.perf_counter() - t0) * 1000.0
        v1_tuned_params.append(best_v1)
        selected_params_log["Legacy Hybrid v1 (Z-Score)"].append(
            {"seed": seed, "z_threshold": best_v1[0], "ga4_gap_threshold_pct": best_v1[1]}
        )

        # 6. EWMA-Hybrid v2 (강건 EWMA + Domain Rules)
        best_v2, best_f1 = (0.15, 3.4, 24.0), -1.0
        for alpha in [0.15, 0.22]:
            for l_mult in [3.0, 3.4, 3.8]:
                for g in [22.0, 25.0]:
                    p_all = predict_ewma_hybrid_v2(feat, alpha, l_mult, g)
                    score = _compute_binary_metrics(y_val, p_all[val_mask.to_numpy()])["f1"]
                    if score > best_f1:
                        best_f1, best_v2 = score, (alpha, l_mult, g)
        t0 = time.perf_counter()
        p_test_v2 = predict_ewma_hybrid_v2(feat, best_v2[0], best_v2[1], best_v2[2])[test_mask.to_numpy()]
        ms_v2 = (time.perf_counter() - t0) * 1000.0
        v2_tuned_params.append(best_v2)
        selected_params_log["EWMA-Hybrid v2 (Production)"].append(
            {"seed": seed, "alpha": best_v2[0], "L": best_v2[1], "ga4_gap_threshold_pct": best_v2[2]}
        )

        preds_map = {
            "Z-Score": (p_test_z, ms_z),
            "IQR": (p_test_iqr, ms_iqr),
            "EWMA": (p_test_ewma, ms_ewma),
            "Isolation Forest": (p_test_if, ms_if),
            "Legacy Hybrid v1 (Z-Score)": (p_test_v1, ms_v1),
            "EWMA-Hybrid v2 (Production)": (p_test_v2, ms_v2),
        }

        for m_name, (p_vec, ms_val) in preds_map.items():
            metrics = _compute_binary_metrics(y_test, p_vec)
            metrics["runtime_ms"] = round(ms_val, 2)
            per_seed_results[m_name].append(metrics)
            for k in ["tp", "fp", "tn", "fn"]:
                agg_cm[m_name][k] += metrics[k]

            for a_type in ANOMALY_TYPES:
                mask = (test_df["anomaly_type"] == a_type).to_numpy()
                total = int(np.sum(mask))
                hits = int(np.sum(p_vec[mask] == 1)) if total > 0 else 0
                by_type_hits[m_name][a_type][0] += hits
                by_type_hits[m_name][a_type][1] += total

            for sev in ["mild", "moderate", "severe"]:
                mask = (test_df["anomaly_severity"] == sev).to_numpy()
                total = int(np.sum(mask))
                hits = int(np.sum(p_vec[mask] == 1)) if total > 0 else 0
                by_sev_hits[m_name][sev][0] += hits
                by_sev_hits[m_name][sev][1] += total

        if seed_idx == 0:
            temp = test_df[["date", "is_anomaly"]].copy()
            temp["zscore"] = p_test_z
            temp["ewma"] = p_test_ewma
            temp["iso"] = p_test_if
            temp["hybridV1"] = p_test_v1
            temp["ewmaHybridV2"] = p_test_v2
            daily = temp.groupby("date", as_index=False).sum()
            for _, row in daily.iterrows():
                timeline_series.append(
                    {
                        "date": row["date"],
                        "actual": int(row["is_anomaly"]),
                        "ewma": int(row["ewma"]),
                        "hybridV1": int(row["hybridV1"]),
                        "ewmaHybridV2": int(row["ewmaHybridV2"]),
                        "isolationForest": int(row["iso"]),
                    }
                )

    # --- 새로운 독립 Holdout 3개 시드에서 Legacy Hybrid v1 vs EWMA-Hybrid v2 고정 파라미터 검증 ---
    fixed_v1_z = float(np.median([p[0] for p in v1_tuned_params]))
    fixed_v1_g = float(np.median([p[1] for p in v1_tuned_params]))
    fixed_v2_a = float(np.median([p[0] for p in v2_tuned_params]))
    fixed_v2_l = float(np.median([p[1] for p in v2_tuned_params]))
    fixed_v2_g = float(np.median([p[2] for p in v2_tuned_params]))

    ind_v1_runs, ind_v2_runs = [], []
    ind_v1_cm = {"tp": 0, "fp": 0, "tn": 0, "fn": 0}
    ind_v2_cm = {"tp": 0, "fp": 0, "tn": 0, "fn": 0}

    for h_seed in INDEPENDENT_HOLDOUT_SEEDS:
        hdf = generate_research_dataset(h_seed)
        hfeat = build_rolling_features(hdf, window=14)
        hmask = hfeat["split"] == "test"
        hy = hfeat.loc[hmask, "is_anomaly"].to_numpy()

        t0 = time.perf_counter()
        hp1 = predict_hybrid_v1(hfeat.loc[hmask], fixed_v1_z, fixed_v1_g)
        hm1 = _compute_binary_metrics(hy, hp1)
        hm1["runtime_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
        ind_v1_runs.append(hm1)
        for k in ind_v1_cm:
            ind_v1_cm[k] += hm1[k]

        t0 = time.perf_counter()
        hp2 = predict_ewma_hybrid_v2(hfeat, fixed_v2_a, fixed_v2_l, fixed_v2_g)[hmask.to_numpy()]
        hm2 = _compute_binary_metrics(hy, hp2)
        hm2["runtime_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
        ind_v2_runs.append(hm2)
        for k in ind_v2_cm:
            ind_v2_cm[k] += hm2[k]

    def _agg_ind(name: str, runs: List[Dict], cm: Dict, params: Dict) -> Dict:
        return {
            "model": name,
            "precisionMean": round(float(np.mean([r["precision"] for r in runs])), 2),
            "recallMean": round(float(np.mean([r["recall"] for r in runs])), 2),
            "f1Mean": round(float(np.mean([r["f1"] for r in runs])), 2),
            "fprMean": round(float(np.mean([r["fpr"] for r in runs])), 2),
            "runtimeMsMean": round(float(np.mean([r["runtime_ms"] for r in runs])), 2),
            "confusionMatrix": cm,
            "fixedParams": params,
        }

    ind_v1_summary = _agg_ind(
        "Legacy Hybrid v1 (Z-Score)",
        ind_v1_runs,
        ind_v1_cm,
        {"z_threshold": fixed_v1_z, "ga4_gap_threshold_pct": fixed_v1_g},
    )
    ind_v2_summary = _agg_ind(
        "EWMA-Hybrid v2 (Production)",
        ind_v2_runs,
        ind_v2_cm,
        {"alpha": fixed_v2_a, "L": fixed_v2_l, "ga4_gap_threshold_pct": fixed_v2_g},
    )

    selected_prod_model = (
        "EWMA-Hybrid v2 (Production)"
        if ind_v2_summary["f1Mean"] >= ind_v1_summary["f1Mean"]
        else "Legacy Hybrid v1 (Z-Score)"
    )

    summary_models = []
    for m_name in model_names:
        runs = per_seed_results[m_name]
        cm = agg_cm[m_name]
        summary_models.append(
            {
                "model": m_name,
                "precisionMean": round(float(np.mean([r["precision"] for r in runs])), 2),
                "precisionStd": round(float(np.std([r["precision"] for r in runs])), 2),
                "recallMean": round(float(np.mean([r["recall"] for r in runs])), 2),
                "recallStd": round(float(np.std([r["recall"] for r in runs])), 2),
                "f1Mean": round(float(np.mean([r["f1"] for r in runs])), 2),
                "f1Std": round(float(np.std([r["f1"] for r in runs])), 2),
                "fprMean": round(float(np.mean([r["fpr"] for r in runs])), 2),
                "fprStd": round(float(np.std([r["fpr"] for r in runs])), 2),
                "runtimeMsMean": round(float(np.mean([r["runtime_ms"] for r in runs])), 2),
                "confusionMatrix": cm,
                "recallByType": {
                    t: round((hits / total * 100.0), 1) if total > 0 else 0.0
                    for t, (hits, total) in by_type_hits[m_name].items()
                },
                "recallBySeverity": {
                    s: round((hits / total * 100.0), 1) if total > 0 else 0.0
                    for s, (hits, total) in by_sev_hits[m_name].items()
                },
                "selectedParamsSample": selected_params_log[m_name][0],
            }
        )

    return {
        "experimentSetup": {
            "seeds": RESEARCH_SEEDS,
            "independentHoldoutSeeds": INDEPENDENT_HOLDOUT_SEEDS,
            "totalDaysPerSeed": 180,
            "campaignsPerSeed": 9,
            "splitPolicy": "Strict Temporal Split: Train (Day 1–90) / Validation (Day 91–135, Threshold Tuning Only) / Holdout Test (Day 136–180, Final Evaluation Only)",
            "leakagePrevention": "Rolling statistics use shift(1) past-only windows; thresholds are locked on Validation before evaluating Holdout Test, and operational model selection is verified on 3 separate unseen Holdout seeds.",
            "evaluatedTestCampaignDaysTotal": len(RESEARCH_SEEDS) * 45 * 9,
        },
        "models": summary_models,
        "independentProductionValidation": {
            "seeds": INDEPENDENT_HOLDOUT_SEEDS,
            "evaluatedCampaignDays": len(INDEPENDENT_HOLDOUT_SEEDS) * 45 * 9,
            "comparison": [ind_v1_summary, ind_v2_summary],
            "selectedOperationalModel": selected_prod_model,
            "f1GainPctPt": round(ind_v2_summary["f1Mean"] - ind_v1_summary["f1Mean"], 2),
            "rationale": (
                f"튜닝에 전혀 사용하지 않은 독립 Holdout 3시드({INDEPENDENT_HOLDOUT_SEEDS})에서 "
                f"고정 파라미터 비교 결과 EWMA-Hybrid v2(F1 {ind_v2_summary['f1Mean']}%, FPR {ind_v2_summary['fprMean']}%)가 "
                f"Legacy Hybrid v1(F1 {ind_v1_summary['f1Mean']}%, FPR {ind_v1_summary['fprMean']}%) 대비 "
                f"{ind_v2_summary['f1Mean'] - ind_v1_summary['f1Mean']:+.2f}%p 차이를 기록해 "
                f"{selected_prod_model}을 실시간 Diagnostics 기본 모델로 채택했습니다."
            ),
        },
        "holdoutTimeline": timeline_series,
    }
