"""
Python 독립 Holdout 3개 시드(20261219~20261221) 데이터 및
Python EWMA-Hybrid v2 예측 결과를 JSON으로 내보내어,
TypeScript 운영 엔진(src/lib/anomaly-detector.ts)과의
(1) 코어 알고리즘 Parity(일치율) 및 (2) TS 운영 엔진 자체 Precision/Recall/F1/FPR을
Vitest에서 독립 검증할 수 있도록 합니다.
"""

from __future__ import annotations
import json
import os
import sys

class _BlockBrokenPyarrow:
    def find_spec(self, fullname, path, target=None):
        if fullname == "pyarrow" or fullname.startswith("pyarrow."):
            raise ModuleNotFoundError("pyarrow disabled")
        return None

try:
    import pyarrow  # noqa: F401
except Exception:
    for _k in [k for k in list(sys.modules) if k == "pyarrow" or k.startswith("pyarrow.")]:
        sys.modules.pop(_k, None)
    sys.meta_path.insert(0, _BlockBrokenPyarrow())

from data_generator import INDEPENDENT_HOLDOUT_SEEDS, generate_research_dataset
from anomaly_benchmark import build_rolling_features, predict_ewma_hybrid_v2


def main():
    datasets = []
    # 독립 Holdout 검증에서 사용된 고정 파라미터와 동일
    alpha, l_mult, ga4_thresh = 0.15, 3.8, 22.0

    for seed in INDEPENDENT_HOLDOUT_SEEDS:
        df = generate_research_dataset(seed)
        feat = build_rolling_features(df, window=14)
        preds = predict_ewma_hybrid_v2(feat, alpha=alpha, l_mult=l_mult, ga4_thresh=ga4_thresh)
        feat["py_pred"] = preds

        rows = []
        for _, r in feat.iterrows():
            rows.append(
                {
                    "date": str(r["date"]),
                    "dayIdx": int(r["day_idx"]),
                    "split": str(r["split"]),
                    "channel": str(r["channel"]),
                    "campaignId": str(r["campaign_id"]),
                    "campaignName": str(r["campaign_name"]),
                    "dailyBudget": float(r["daily_budget"]),
                    "spend": float(r["spend"]),
                    "impressions": int(r["impressions"]),
                    "clicks": int(r["clicks"]),
                    "conversions": int(r["conversions"]),
                    "revenue": float(r["revenue"]),
                    "ga4Conversions": int(r["ga4_conversions"]),
                    "ga4Revenue": float(r["ga4_revenue"]),
                    "targetRoas": float(r["target_roas"]),
                    "targetCpa": float(r["target_cpa"]),
                    "isAnomaly": int(r["is_anomaly"]),
                    "pyPred": int(r["py_pred"]),
                }
            )
        datasets.append({"seed": seed, "rows": rows})

    out_path = os.path.join(os.path.dirname(__file__), "holdout_parity_dataset.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(
            {
                "fixedParams": {"alpha": alpha, "L": l_mult, "ga4Thresh": ga4_thresh},
                "seeds": INDEPENDENT_HOLDOUT_SEEDS,
                "datasets": datasets,
            },
            f,
            ensure_ascii=False,
        )
    print(f"Exported parity dataset -> {os.path.abspath(out_path)} ({len(datasets)} seeds)")


if __name__ == "__main__":
    main()
