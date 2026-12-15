"""
AdPilot AX 2.0 — 전체 비즈니스 애널리틱스 연구 실험 통합 실행기
단일 실행으로 5개 연구 모듈을 모두 수행하고 재현성 메타데이터(버전, 시드, 파라미터)와
실측 결과를 src/data/research-results.json으로 내보냅니다.
"""

from __future__ import annotations
import json
import os
import platform
import sys
import time
from datetime import datetime, timezone

# 구버전 pyarrow(NumPy 1.x ABI)가 설치된 환경에서 NumPy 2.x와의 충돌 방지
class _BlockBrokenPyarrow:
    def find_spec(self, fullname, path, target=None):
        if fullname == "pyarrow" or fullname.startswith("pyarrow."):
            raise ModuleNotFoundError("pyarrow disabled due to NumPy 2.x ABI mismatch")
        return None


try:
    import pyarrow  # noqa: F401
except Exception:
    for _k in [k for k in list(sys.modules) if k == "pyarrow" or k.startswith("pyarrow.")]:
        sys.modules.pop(_k, None)
    sys.meta_path.insert(0, _BlockBrokenPyarrow())

import numpy as np
import pandas as pd
import scipy
import sklearn

try:
    import xgboost
    xgb_ver = xgboost.__version__
except ImportError:
    xgb_ver = "NOT_INSTALLED"

try:
    import statsmodels
    sm_ver = statsmodels.__version__
except ImportError:
    sm_ver = "NOT_INSTALLED"

from data_generator import RESEARCH_SEEDS
from anomaly_benchmark import run_anomaly_benchmark
from performance_forecast import run_performance_forecast
from budget_optimizer import run_budget_optimization
from ab_testing import run_ab_testing_benchmark
from agent_evaluation import run_agent_evaluation


def main():
    t_start = time.perf_counter()
    print("[AdPilot AX 2.0 Research Runner] Starting reproducible experiments...")

    print("1/5 Running Anomaly Detection Benchmark (5 models × 5 seeds × 180 days)...")
    anomaly_res = run_anomaly_benchmark()

    print("2/5 Running Performance Forecasting (4 models × 4 targets, 5-fold Rolling Backtest)...")
    forecast_res = run_performance_forecast(seed=RESEARCH_SEEDS[0])

    print("3/5 Running SciPy SLSQP Budget Optimization...")
    budget_res = run_budget_optimization(seed=RESEARCH_SEEDS[0])

    print("4/5 Running A/B Testing Statistical Analysis...")
    ab_res = run_ab_testing_benchmark(seed=RESEARCH_SEEDS[0])

    print("5/5 Running AI Agent 3-Way Evaluation...")
    agent_res = run_agent_evaluation(seed=RESEARCH_SEEDS[0])

    total_sec = round(time.perf_counter() - t_start, 2)

    payload = {
        "metadata": {
            "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
            "totalExperimentSeconds": total_sec,
            "pythonVersion": platform.python_version(),
            "libraries": {
                "numpy": np.__version__,
                "pandas": pd.__version__,
                "scipy": scipy.__version__,
                "scikit-learn": sklearn.__version__,
                "xgboost": xgb_ver,
                "statsmodels": sm_ver,
            },
            "randomSeeds": RESEARCH_SEEDS,
            "dataOriginNotice": (
                "본 연구 실험은 실제 외부 고객사 데이터가 아닌 재현 가능한 다중 시드(5 seeds × 180 days) "
                "시뮬레이션 데이터셋으로 수행되었으며, 웹 앱에서는 사용자 CSV/Excel 업로드 데이터와 명확히 구분됩니다."
            ),
        },
        "anomalyDetection": anomaly_res,
        "performanceForecast": forecast_res,
        "budgetOptimization": budget_res,
        "abTesting": ab_res,
        "agentEvaluation": agent_res,
    }

    out_path = os.path.join(os.path.dirname(__file__), "..", "src", "data", "research-results.json")
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(f"\n[DONE] Saved reproducible research results -> {os.path.abspath(out_path)} ({total_sec}s)")
    print("--- Summary ---")
    for m in anomaly_res["models"]:
        print(f"  Anomaly | {m['model']:20s} | P={m['precisionMean']:5.1f}% R={m['recallMean']:5.1f}% F1={m['f1Mean']:5.1f}% FPR={m['fprMean']:4.1f}% ({m['runtimeMsMean']}ms)")
    for t_key, t_val in forecast_res["targets"].items():
        best_m = min(t_val["models"], key=lambda x: x["rmse"])
        print(f"  Forecast| {t_key:12s} | Best={best_m['model']} RMSE={best_m['rmse']} R2={best_m['r2']}")
    print(
        f"  Budget  | Solver={budget_res['problemFormulation']['solverStatus']} "
        f"| vs Baseline={budget_res['liftSummary']['simulatedRevenueDiffVsBaselinePct']}% "
        f"| vs Proportional={budget_res['liftSummary']['simulatedRevenueDiffVsProportionalPct']}% "
        f"| vs Equal={budget_res['liftSummary']['simulatedRevenueDiffVsEqualPct']}%"
    )
    ind = anomaly_res["independentProductionValidation"]
    print(
        f"  ProdVal | Selected={ind['selectedOperationalModel']} (F1 gain={ind['f1GainPctPt']:+.2f}%p on 3 unseen Holdout seeds)"
    )
    print(
        f"  Agent B | Numeric={agent_res['comparison'][1]['numericAccuracyPct']}% "
        f"Evidence={agent_res['comparison'][1]['evidenceAlignmentPct']}% "
        f"Tool={agent_res['comparison'][1]['toolSelectionAccuracyPct']}% "
        f"AvgLatency={agent_res['comparison'][1]['avgLatencyMs']}ms "
        f"| Live LLM Key={agent_res['liveApiKeyDetected']}"
    )


if __name__ == "__main__":
    main()
