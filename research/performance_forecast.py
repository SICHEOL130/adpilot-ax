"""
AdPilot AX 2.0 — 광고 성과 시계열 예측 연구 모듈
비교 모델:
1. Moving Average Baseline (7일 과거 이동평균)
2. Linear Regression (Ridge 규제 선형회귀)
3. Random Forest Regressor (scikit-learn)
4. XGBoost Regressor (xgboost, 미설치 환경에서는 HistGradientBoostingRegressor 대체 가능하지만 실제 XGBoost 우선 사용)

예측 대상: spend, conversions, revenue, roas
데이터 누수 방지 원칙:
- 예측 시점 t에서 t-1 이하의 과거 실적 Lag/Rolling 통계와 사전 확정 변수(planned daily_budget, 요일, 주말, 월초 프로모션, 매체 원-핫)만 입력 피처로 사용
- 당일(t)의 실제 spend, impressions, clicks, conversions, revenue는 어떤 타겟의 입력 피처로도 절대 사용하지 않음
- Rolling Origin Backtest (확장 윈도우 5-Fold 시계열 교차 검증) 적용
"""

from __future__ import annotations
import time
from typing import Dict, List, Tuple
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

try:
    from xgboost import XGBRegressor
    HAS_XGBOOST = True
except ImportError:
    from sklearn.ensemble import HistGradientBoostingRegressor
    HAS_XGBOOST = False

from data_generator import generate_research_dataset

TARGETS = ["spend", "conversions", "revenue", "roas"]
TARGET_LABELS = {
    "spend": "일일 광고비 (KRW)",
    "conversions": "일일 전환 수 (건)",
    "revenue": "일일 매출 (KRW)",
    "roas": "일일 ROAS (%)",
}


def _prepare_forecast_features(df: pd.DataFrame) -> Tuple[pd.DataFrame, List[str]]:
    """
    캠페인-일자 단위에서 예측 시점 t 이전에 확정된 변수만 피처로 구성합니다.
    """
    parts = []
    for cid, grp in df.sort_values("day_idx").groupby("campaign_id", sort=False):
        g = grp.copy()
        # 과거 시차(Lag) 및 이동평균(Rolling) — 모두 shift(1) 이상만 사용!
        for col in ["spend", "conversions", "revenue", "roas", "ctr", "cvr"]:
            g[f"{col}_lag1"] = g[col].shift(1)
            g[f"{col}_lag7"] = g[col].shift(7)
            g[f"{col}_ma7"] = g[col].shift(1).rolling(7).mean()
            g[f"{col}_ma14"] = g[col].shift(1).rolling(14).mean()
            g[f"{col}_std7"] = g[col].shift(1).rolling(7).std()

        g["budget_plan_ratio"] = g["daily_budget"] / g["spend_ma7"].replace(0, np.nan)
        parts.append(g)

    full = pd.concat(parts, ignore_index=True).sort_values(["day_idx", "campaign_id"]).reset_index(drop=True)
    ch_dummies = pd.get_dummies(full["channel"], prefix="ch", dtype=float)
    full = pd.concat([full, ch_dummies], axis=1)

    feature_cols = [
        "daily_budget",
        "budget_plan_ratio",
        "dow",
        "is_weekend",
        "is_payday_window",
        "spend_lag1",
        "spend_lag7",
        "spend_ma7",
        "spend_ma14",
        "conversions_lag1",
        "conversions_lag7",
        "conversions_ma7",
        "conversions_ma14",
        "revenue_lag1",
        "revenue_lag7",
        "revenue_ma7",
        "revenue_ma14",
        "roas_lag1",
        "roas_lag7",
        "roas_ma7",
        "roas_ma14",
        "ctr_ma7",
        "cvr_ma7",
    ] + list(ch_dummies.columns)

    # 결측치가 없는 구간(day_idx >= 14)만 사용
    clean = full.dropna(subset=feature_cols + TARGETS).reset_index(drop=True)
    return clean, feature_cols


def run_performance_forecast(seed: int = 20261214) -> Dict:
    df = generate_research_dataset(seed)
    clean_df, feature_cols = _prepare_forecast_features(df)

    # Rolling Origin Backtest (5개 시계열 폴드: 각 14일 예측 구간, 총 70일 Out-of-Sample 평가)
    # Fold 1: train < 110, test 110..123
    # Fold 2: train < 124, test 124..137
    # Fold 3: train < 138, test 138..151
    # Fold 4: train < 152, test 152..165
    # Fold 5: train < 166, test 166..179
    fold_cutoffs = [(110, 124), (124, 138), (138, 152), (152, 166), (166, 180)]
    xgb_label = "XGBoost" if HAS_XGBOOST else "GradientBoosting (Fallback)"

    target_results: Dict[str, Dict] = {}

    for target in TARGETS:
        preds_store = {
            "Moving Average (7d)": [],
            "Linear Regression": [],
            "Random Forest": [],
            xgb_label: [],
        }
        actuals_store: List[float] = []
        dates_store: List[str] = []
        runtimes = {k: 0.0 for k in preds_store}
        last_fold_importances: Dict[str, Dict[str, float]] = {}

        for fold_idx, (t_start, t_end) in enumerate(fold_cutoffs):
            tr = clean_df[clean_df["day_idx"] < t_start]
            te = clean_df[(clean_df["day_idx"] >= t_start) & (clean_df["day_idx"] < t_end)]

            X_tr = tr[feature_cols].to_numpy(dtype=float)
            y_tr = tr[target].to_numpy(dtype=float)
            X_te = te[feature_cols].to_numpy(dtype=float)
            y_te = te[target].to_numpy(dtype=float)

            actuals_store.extend(y_te.tolist())
            dates_store.extend(te["date"].tolist())

            # 1. Moving Average Baseline
            t0 = time.perf_counter()
            p_ma = te[f"{target}_ma7"].to_numpy(dtype=float)
            runtimes["Moving Average (7d)"] += (time.perf_counter() - t0) * 1000.0
            preds_store["Moving Average (7d)"].extend(p_ma.tolist())

            # 2. Linear Regression (Ridge)
            t0 = time.perf_counter()
            lr = Ridge(alpha=10.0)
            lr.fit(X_tr, y_tr)
            p_lr = lr.predict(X_te)
            runtimes["Linear Regression"] += (time.perf_counter() - t0) * 1000.0
            preds_store["Linear Regression"].extend(p_lr.tolist())

            # 3. Random Forest
            t0 = time.perf_counter()
            rf = RandomForestRegressor(
                n_estimators=120,
                max_depth=8,
                min_samples_leaf=4,
                random_state=seed + fold_idx,
                n_jobs=-1,
            )
            rf.fit(X_tr, y_tr)
            p_rf = rf.predict(X_te)
            runtimes["Random Forest"] += (time.perf_counter() - t0) * 1000.0
            preds_store["Random Forest"].extend(p_rf.tolist())

            # 4. XGBoost
            t0 = time.perf_counter()
            if HAS_XGBOOST:
                xgb = XGBRegressor(
                    n_estimators=140,
                    max_depth=4,
                    learning_rate=0.06,
                    subsample=0.85,
                    colsample_bytree=0.85,
                    random_state=seed + fold_idx,
                    verbosity=0,
                )
            else:
                xgb = HistGradientBoostingRegressor(
                    max_iter=140, max_depth=4, learning_rate=0.06, random_state=seed + fold_idx
                )
            xgb.fit(X_tr, y_tr)
            p_xgb = xgb.predict(X_te)
            runtimes[xgb_label] += (time.perf_counter() - t0) * 1000.0
            preds_store[xgb_label].extend(p_xgb.tolist())

            if fold_idx == len(fold_cutoffs) - 1:
                if hasattr(rf, "feature_importances_"):
                    last_fold_importances["Random Forest"] = {
                        feature_cols[i]: round(float(rf.feature_importances_[i]) * 100.0, 2)
                        for i in range(len(feature_cols))
                    }
                if hasattr(xgb, "feature_importances_"):
                    last_fold_importances[xgb_label] = {
                        feature_cols[i]: round(float(xgb.feature_importances_[i]) * 100.0, 2)
                        for i in range(len(feature_cols))
                    }

        y_true_arr = np.array(actuals_store, dtype=float)
        model_metrics = []
        for m_name, p_list in preds_store.items():
            p_arr = np.array(p_list, dtype=float)
            mae = float(mean_absolute_error(y_true_arr, p_arr))
            rmse = float(np.sqrt(mean_squared_error(y_true_arr, p_arr)))
            r2 = float(r2_score(y_true_arr, p_arr))
            nonzero = y_true_arr > 0
            mape = (
                float(np.mean(np.abs((y_true_arr[nonzero] - p_arr[nonzero]) / y_true_arr[nonzero])) * 100.0)
                if np.any(nonzero)
                else 0.0
            )
            model_metrics.append(
                {
                    "model": m_name,
                    "mae": round(mae, 2),
                    "rmse": round(rmse, 2),
                    "mape": round(mape, 2),
                    "r2": round(r2, 4),
                    "runtimeMs": round(runtimes[m_name], 1),
                }
            )

        # 일별 합계(또는 ROAS는 평균) 실제 vs 예측 시계열 (최근 35일)
        ts_df = pd.DataFrame(
            {
                "date": dates_store,
                "actual": y_true_arr,
                "ma": preds_store["Moving Average (7d)"],
                "lr": preds_store["Linear Regression"],
                "rf": preds_store["Random Forest"],
                "xgb": preds_store[xgb_label],
            }
        )
        if target == "roas":
            daily_ts = ts_df.groupby("date", as_index=False).mean()
        else:
            daily_ts = ts_df.groupby("date", as_index=False).sum()

        daily_ts = daily_ts.tail(35)
        series = [
            {
                "date": row["date"],
                "actual": round(float(row["actual"]), 1),
                "movingAverage": round(float(row["ma"]), 1),
                "linearRegression": round(float(row["lr"]), 1),
                "randomForest": round(float(row["rf"]), 1),
                "xgboost": round(float(row["xgb"]), 1),
            }
            for _, row in daily_ts.iterrows()
        ]

        # 상위 8개 Feature Importance (XGBoost 우선, 없으면 RF)
        imp_src = last_fold_importances.get(xgb_label) or last_fold_importances.get("Random Forest", {})
        top_features = sorted(
            [{"feature": k, "importancePct": v} for k, v in imp_src.items()],
            key=lambda x: x["importancePct"],
            reverse=True,
        )[:8]

        target_results[target] = {
            "target": target,
            "label": TARGET_LABELS[target],
            "models": model_metrics,
            "series": series,
            "featureImportance": top_features,
        }

    return {
        "experimentSetup": {
            "seed": seed,
            "backtestMethod": "5-Fold Expanding-Window Rolling Origin Backtest (14-day horizon × 5 folds = 70 days out-of-sample)",
            "leakageFreeFeatures": [
                "사전 확정 계획 변수: daily_budget, budget_plan_ratio, dow, is_weekend, is_payday_window, channel one-hot",
                "과거 실적 시차 변수(t-1 이하): lag1, lag7, 7일/14일 이동평균(spend, conversions, revenue, roas, ctr, cvr)",
            ],
            "excludedFutureLeakage": "당일(t)의 실제 spend, impressions, clicks, conversions, revenue는 입력 피처에서 완전 배제",
            "xgboostAvailable": HAS_XGBOOST,
        },
        "targets": target_results,
    }
