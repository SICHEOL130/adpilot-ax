"""
AdPilot AX 2.1 — SciPy SLSQP 수리적 최적화 기반 광고 예산 배분 연구 모듈
개선 사항 (v2.1):
1. 원 단위(10^7~10^8) 비스케일링으로 인한 SLSQP 유한차분 Gradient 붕괴 문제를 해결하기 위해
   예산 비중 w_i = b_i / B_total (O(1) 스케일) 및 정규화 목적함수(-R(w)/R_ref) 적용
2. 목적함수 및 제약조건의 해석적 Gradient(Jacobian) 직접 제공
3. 다중 초기값(Multi-start: 균등, 기존 비중, 매출 비례 + 4개 Dirichlet 난수) 검증으로 전역 최적성 확보
4. 모든 비교 전략(Equal, Baseline, Proportional, SLSQP)의 제약조건 충족 여부 및 실제 제약 오차 검증
5. 솔버 실패 시 실패 사실을 명시하고 제약 내 안전한 대체해(Feasible Projected Fallback) 제공
"""

from __future__ import annotations
from typing import Dict, List, Tuple
import numpy as np
import pandas as pd
from scipy.optimize import minimize

from data_generator import generate_research_dataset

CHANNELS = ["Google Ads", "Meta Ads", "Naver Search", "Kakao Moment"]


def _fit_channel_response_curves(df: pd.DataFrame, seed: int = 20261214) -> Dict[str, Dict]:
    normal = df[(df["is_anomaly"] == 0) & (df["day_idx"] < 135)].copy()
    normal["week_idx"] = normal["day_idx"] // 7
    weekly = (
        normal.groupby(["channel", "week_idx"], as_index=False)
        .agg({"spend": "sum", "revenue": "sum", "conversions": "sum"})
    )

    rng = np.random.default_rng(seed)
    params: Dict[str, Dict] = {}

    prior_betas = {
        "Google Ads": 0.83,
        "Meta Ads": 0.80,
        "Naver Search": 0.77,
        "Kakao Moment": 0.73,
    }

    for ch in CHANNELS:
        sub = weekly[weekly["channel"] == ch]
        spends = sub["spend"].to_numpy(dtype=float)
        revs = sub["revenue"].to_numpy(dtype=float)
        convs = sub["conversions"].to_numpy(dtype=float)

        log_x = np.log(np.maximum(spends, 1.0))
        log_y = np.log(np.maximum(revs, 1.0))
        if len(log_x) >= 4 and np.std(log_x) > 1e-6:
            slope, _ = np.polyfit(log_x, log_y, 1)
            beta_hat = float(np.clip(0.45 * slope + 0.55 * prior_betas[ch], 0.65, 0.88))
        else:
            beta_hat = prior_betas[ch]

        mean_spend = float(np.mean(spends))
        mean_rev = float(np.mean(revs))
        mean_conv = float(np.mean(convs))

        alpha = mean_rev / (mean_spend ** beta_hat)
        gamma = mean_conv / (mean_spend ** beta_hat)

        boot_ratios = []
        for _ in range(200):
            idx = rng.integers(0, len(revs), size=len(revs))
            b_sp = float(np.mean(spends[idx]))
            b_rv = float(np.mean(revs[idx]))
            if b_sp > 0:
                boot_ratios.append(b_rv / b_sp)
        roas_ci_half_pct = float(1.96 * np.std(boot_ratios) / max(np.mean(boot_ratios), 1e-6))

        params[ch] = {
            "channel": ch,
            "baselineWeeklySpend": round(mean_spend, 0),
            "baselineWeeklyRevenue": round(mean_rev, 0),
            "baselineWeeklyConversions": round(mean_conv, 1),
            "baselineRoas": round((mean_rev / mean_spend) * 100.0, 2),
            "beta": round(beta_hat, 4),
            "alpha": float(alpha),
            "gamma": float(gamma),
            "uncertaintyHalfWidthRatio": round(roas_ci_half_pct, 4),
        }

    return params


def _check_constraints(
    alloc: np.ndarray,
    total_budget: float,
    bounds_krw: List[Tuple[float, float]],
    params_list: List[Dict],
    min_roas_pct: float,
) -> Dict:
    budget_err_ratio = abs(float(np.sum(alloc)) - total_budget) / max(total_budget, 1.0)
    bound_violations = []
    max_bound_err_ratio = 0.0
    for i, (lo, hi) in enumerate(bounds_krw):
        val = float(alloc[i])
        if val < lo - 1.0:
            err = (lo - val) / max(total_budget, 1.0)
            max_bound_err_ratio = max(max_bound_err_ratio, err)
            bound_violations.append(f"{params_list[i]['channel']} 하한 미달")
        elif val > hi + 1.0:
            err = (val - hi) / max(total_budget, 1.0)
            max_bound_err_ratio = max(max_bound_err_ratio, err)
            bound_violations.append(f"{params_list[i]['channel']} 상한 초과")

    exp_rev = sum(
        params_list[i]["alpha"] * (max(float(alloc[i]), 1.0) ** params_list[i]["beta"])
        for i in range(len(params_list))
    )
    exp_roas = (exp_rev / max(float(np.sum(alloc)), 1.0)) * 100.0
    roas_shortfall = max(0.0, min_roas_pct - exp_roas)

    max_violation = max(budget_err_ratio, max_bound_err_ratio, roas_shortfall / 100.0)
    satisfied = (budget_err_ratio < 1e-5) and (len(bound_violations) == 0) and (roas_shortfall <= 1e-4)

    return {
        "constraintsSatisfied": bool(satisfied),
        "budgetErrorRatio": round(budget_err_ratio, 8),
        "maxConstraintViolation": round(max_violation, 8),
        "boundViolations": bound_violations,
        "roasShortfallPctPt": round(roas_shortfall, 4),
    }


def _evaluate_allocation(
    alloc: np.ndarray,
    params_list: List[Dict],
    label: str,
    total_budget: float,
    bounds_krw: List[Tuple[float, float]],
    min_roas_pct: float,
) -> Dict:
    spent_sum = float(np.sum(alloc))
    total_rev = 0.0
    total_conv = 0.0
    var_rev = 0.0
    ch_rows = []

    for i, p in enumerate(params_list):
        b = float(alloc[i])
        rev = p["alpha"] * (max(b, 1.0) ** p["beta"])
        conv = p["gamma"] * (max(b, 1.0) ** p["beta"])
        half = rev * p["uncertaintyHalfWidthRatio"]
        var_rev += (half / 1.96) ** 2
        total_rev += rev
        total_conv += conv
        ch_rows.append(
            {
                "channel": p["channel"],
                "budget": round(b, 0),
                "sharePct": round((b / spent_sum) * 100.0, 2) if spent_sum > 0 else 0.0,
                "expectedRevenue": round(rev, 0),
                "expectedConversions": round(conv, 1),
                "expectedRoas": round((rev / b) * 100.0, 2) if b > 0 else 0.0,
                "expectedCpa": round(b / conv, 0) if conv > 0 else None,
            }
        )

    ci95_half = 1.96 * np.sqrt(var_rev)
    constraint_check = _check_constraints(alloc, total_budget, bounds_krw, params_list, min_roas_pct)

    return {
        "strategy": label,
        "totalBudget": round(spent_sum, 0),
        "expectedRevenue": round(total_rev, 0),
        "expectedRevenueCi95Low": round(max(0.0, total_rev - ci95_half), 0),
        "expectedRevenueCi95High": round(total_rev + ci95_half, 0),
        "expectedConversions": round(total_conv, 1),
        "expectedRoas": round((total_rev / spent_sum) * 100.0, 2) if spent_sum > 0 else 0.0,
        "expectedCpa": round(spent_sum / total_conv, 0) if total_conv > 0 else None,
        "constraintCheck": constraint_check,
        "channels": ch_rows,
    }


def _project_to_feasible_box_simplex(
    w: np.ndarray, lo: np.ndarray, hi: np.ndarray
) -> np.ndarray:
    """
    단순 투영(Bisection on Lagrange multiplier): sum(clip(w - tau, lo, hi)) = 1
    최적화 실패 시 안전한 제약 만족 대체해 생성용.
    """
    low_t = float(np.min(w - hi) - 1.0)
    high_t = float(np.max(w - lo) + 1.0)
    for _ in range(80):
        mid = 0.5 * (low_t + high_t)
        s = float(np.sum(np.clip(w - mid, lo, hi)))
        if s > 1.0:
            low_t = mid
        else:
            high_t = mid
    return np.clip(w - 0.5 * (low_t + high_t), lo, hi)


def _solve_slsqp_multistart(
    total_budget: float,
    params_list: List[Dict],
    bounds_krw: List[Tuple[float, float]],
    min_roas_pct: float = 350.0,
    seed: int = 20261214,
) -> Dict:
    """
    스케일링된 비중 변수 w = b / total_budget + 해석적 Gradient + 7개 다중 초기값 SLSQP 최적화
    """
    n = len(params_list)
    alphas = np.array([p["alpha"] for p in params_list], dtype=float)
    betas = np.array([p["beta"] for p in params_list], dtype=float)
    base_vec = np.array([p["baselineWeeklySpend"] for p in params_list], dtype=float)
    base_revs = np.array([p["baselineWeeklyRevenue"] for p in params_list], dtype=float)

    lo_w = np.array([lo / total_budget for lo, _ in bounds_krw], dtype=float)
    hi_w = np.array([hi / total_budget for _, hi in bounds_krw], dtype=float)
    bounds_w = [(float(lo_w[i]), float(hi_w[i])) for i in range(n)]

    # 스케일 정규화 기준 매출 (O(1))
    r_ref = float(np.sum(alphas * np.power(np.maximum(base_vec, 1.0), betas)))
    b_pow = np.power(total_budget, betas)
    coeffs = alphas * b_pow  # R(w) = sum(coeffs * w^betas)

    def obj_fn(w: np.ndarray) -> float:
        w_safe = np.maximum(w, 1e-9)
        return -float(np.sum(coeffs * np.power(w_safe, betas))) / r_ref

    def obj_grad(w: np.ndarray) -> np.ndarray:
        w_safe = np.maximum(w, 1e-9)
        return -(coeffs * betas * np.power(w_safe, betas - 1.0)) / r_ref

    def eq_budget(w: np.ndarray) -> float:
        return float(np.sum(w) - 1.0)

    def eq_budget_jac(w: np.ndarray) -> np.ndarray:
        return np.ones(n, dtype=float)

    def ineq_roas(w: np.ndarray) -> float:
        w_safe = np.maximum(w, 1e-9)
        rev = float(np.sum(coeffs * np.power(w_safe, betas)))
        return (rev / total_budget) * 100.0 - min_roas_pct

    def ineq_roas_jac(w: np.ndarray) -> np.ndarray:
        w_safe = np.maximum(w, 1e-9)
        return (coeffs * betas * np.power(w_safe, betas - 1.0)) * (100.0 / total_budget)

    constraints = [
        {"type": "eq", "fun": eq_budget, "jac": eq_budget_jac},
        {"type": "ineq", "fun": ineq_roas, "jac": ineq_roas_jac},
    ]

    # 다중 초기값 7개 (균등, 기존 비중, 매출 비례, 4개 Dirichlet 난수)
    rng = np.random.default_rng(seed)
    starts = [
        ("equal", _project_to_feasible_box_simplex(np.full(n, 1.0 / n), lo_w, hi_w)),
        ("baseline", _project_to_feasible_box_simplex(base_vec / np.sum(base_vec), lo_w, hi_w)),
        ("proportional", _project_to_feasible_box_simplex(base_revs / np.sum(base_revs), lo_w, hi_w)),
    ]
    for k in range(4):
        w_rand = rng.dirichlet(np.ones(n))
        starts.append((f"random_{k + 1}", _project_to_feasible_box_simplex(w_rand, lo_w, hi_w)))

    best_alloc = None
    best_rev = -1.0
    best_msg = ""
    start_logs = []

    for s_name, w0 in starts:
        res = minimize(
            obj_fn,
            w0,
            jac=obj_grad,
            method="SLSQP",
            bounds=bounds_w,
            constraints=constraints,
            options={"ftol": 1e-12, "maxiter": 500},
        )
        cand_alloc = res.x * total_budget
        chk = _check_constraints(cand_alloc, total_budget, bounds_krw, params_list, min_roas_pct)
        cand_rev = float(np.sum(coeffs * np.power(np.maximum(res.x, 1e-9), betas)))
        start_logs.append(
            {
                "initialPoint": s_name,
                "converged": bool(res.success),
                "constraintsSatisfied": chk["constraintsSatisfied"],
                "maxConstraintViolation": chk["maxConstraintViolation"],
                "expectedRevenue": round(cand_rev, 0),
                "iterations": int(getattr(res, "nit", 0)),
            }
        )
        if res.success and chk["constraintsSatisfied"] and cand_rev > best_rev:
            best_rev = cand_rev
            best_alloc = cand_alloc
            best_msg = str(res.message)

    if best_alloc is None:
        # 안전한 제약 만족 대체해 제공 + 실패 사실 명시
        fallback_w = _project_to_feasible_box_simplex(base_revs / np.sum(base_revs), lo_w, hi_w)
        fallback_alloc = fallback_w * total_budget
        return {
            "alloc": fallback_alloc,
            "solverStatus": "FAILED_FALLBACK",
            "converged": False,
            "message": "모든 다중 초기값에서 SLSQP 제약 수렴에 실패하여 제약 내 매출 비례 투영 대체해를 반환했습니다.",
            "multiStartLogs": start_logs,
        }

    # 모든 수렴 초기값 간 목적함수 일치도(다중 초기값 일관성 검증 지표 — 별도 수학적 전역 증명 대신 수치적 수렴 일치 기록)
    converged_revs = [l["expectedRevenue"] for l in start_logs if l["converged"] and l["constraintsSatisfied"]]
    max_spread_krw = round(max(converged_revs) - min(converged_revs), 2) if converged_revs else 0.0

    return {
        "alloc": best_alloc,
        "solverStatus": "CONVERGED_MULTISTART",
        "converged": True,
        "message": f"{best_msg} (7개 다중 초기값 중 {len(converged_revs)}개 수렴, 초기값 간 해 편차 {max_spread_krw}원)",
        "multiStartSpreadKrw": max_spread_krw,
        "multiStartLogs": start_logs,
    }


def run_budget_optimization(seed: int = 20261214) -> Dict:
    df = generate_research_dataset(seed)
    params_map = _fit_channel_response_curves(df, seed)
    params_list = [params_map[ch] for ch in CHANNELS]

    baseline_total = round(sum(p["baselineWeeklySpend"] for p in params_list), 0)
    base_vec = np.array([p["baselineWeeklySpend"] for p in params_list], dtype=float)
    base_revs = np.array([p["baselineWeeklyRevenue"] for p in params_list], dtype=float)

    min_ratio, max_ratio, min_roas_pct = 0.5, 1.8, 350.0
    bounds_krw = [(max(100000.0, float(b) * min_ratio), float(b) * max_ratio) for b in base_vec]

    # 1. 균등 배분
    equal_alloc = np.full(len(CHANNELS), baseline_total / len(CHANNELS))
    res_equal = _evaluate_allocation(
        equal_alloc, params_list, "균등 배분 (Equal Split)", baseline_total, bounds_krw, min_roas_pct
    )

    # 2. 기존 배분 유지
    res_curr = _evaluate_allocation(
        base_vec, params_list, "기존 배분 유지 (Baseline)", baseline_total, bounds_krw, min_roas_pct
    )

    # 3. 기존 매출 비례 배분
    prop_alloc = baseline_total * (base_revs / np.sum(base_revs))
    res_prop = _evaluate_allocation(
        prop_alloc, params_list, "기존 매출 비례 배분 (Proportional)", baseline_total, bounds_krw, min_roas_pct
    )

    # 4. SciPy SLSQP 수리적 비선형 제약 최적화 (스케일링 + 해석적 Gradient + 7-Start)
    solve_out = _solve_slsqp_multistart(
        baseline_total, params_list, bounds_krw, min_roas_pct=min_roas_pct, seed=seed
    )
    res_opt = _evaluate_allocation(
        solve_out["alloc"],
        params_list,
        "SciPy SLSQP 수리 최적화 (Scaled + Analytic Grad)",
        baseline_total,
        bounds_krw,
        min_roas_pct,
    )

    # 예산 규모별 효율 프론티어 (0.7x ~ 1.5x)
    frontier = []
    for mult in [0.7, 0.85, 1.0, 1.15, 1.3, 1.5]:
        bud = round(baseline_total * mult, 0)
        b_bounds = [
            (max(100000.0, float(b) * min_ratio * min(1.0, mult)), float(b) * max_ratio * max(1.0, mult))
            for b in base_vec
        ]
        p_alloc = base_vec * mult
        o_solve = _solve_slsqp_multistart(bud, params_list, b_bounds, min_roas_pct=300.0, seed=seed)
        ev_p = _evaluate_allocation(p_alloc, params_list, "baseline", bud, b_bounds, 300.0)
        ev_o = _evaluate_allocation(o_solve["alloc"], params_list, "optimized", bud, b_bounds, 300.0)
        frontier.append(
            {
                "budgetMultiplier": f"{int(mult * 100)}%",
                "totalBudgetMan": round(bud / 10000.0, 0),
                "baselineRevenueMan": round(ev_p["expectedRevenue"] / 10000.0, 0),
                "optimizedRevenueMan": round(ev_o["expectedRevenue"] / 10000.0, 0),
                "baselineRoas": ev_p["expectedRoas"],
                "optimizedRoas": ev_o["expectedRoas"],
            }
        )

    lift_vs_curr = round(
        ((res_opt["expectedRevenue"] - res_curr["expectedRevenue"]) / res_curr["expectedRevenue"]) * 100.0,
        2,
    )
    lift_vs_prop = round(
        ((res_opt["expectedRevenue"] - res_prop["expectedRevenue"]) / res_prop["expectedRevenue"]) * 100.0,
        2,
    )
    lift_vs_equal = round(
        ((res_opt["expectedRevenue"] - res_equal["expectedRevenue"]) / res_equal["expectedRevenue"]) * 100.0,
        2,
    )

    return {
        "problemFormulation": {
            "objective": "Maximize Σ α_i · (B · w_i)^(β_i) (정규화 비중 변수 w_i = b_i / B, 해석적 Gradient 제공)",
            "constraints": [
                f"총예산 제약: Σ w_i = 1 (총액 ₩{int(baseline_total):,})",
                "매체별 하한·상한 제약: 기존 매체 예산의 50% ≤ b_i ≤ 180%",
                "최소 통합 ROAS 제약: Simulated Portfolio ROAS ≥ 350%",
            ],
            "solver": "SciPy optimize.minimize (SLSQP + Analytic Jacobian + 7-Start Multi-Start Verification)",
            "solverStatus": solve_out["solverStatus"],
            "solverConverged": solve_out["converged"],
            "solverMessage": solve_out["message"],
            "multiStartSpreadKrw": solve_out.get("multiStartSpreadKrw", None),
            "multiStartLogs": solve_out["multiStartLogs"],
        },
        "channelParameters": [
            {
                "channel": p["channel"],
                "beta": p["beta"],
                "baselineWeeklySpend": p["baselineWeeklySpend"],
                "baselineRoas": p["baselineRoas"],
                "uncertaintyHalfWidthPct": round(p["uncertaintyHalfWidthRatio"] * 100.0, 2),
            }
            for p in params_list
        ],
        "strategies": [res_equal, res_curr, res_prop, res_opt],
        "liftSummary": {
            "simulatedRevenueDiffVsBaselinePct": lift_vs_curr,
            "simulatedRevenueDiffVsProportionalPct": lift_vs_prop,
            "simulatedRevenueDiffVsEqualPct": lift_vs_equal,
            "note": "본 백분율은 과거 데이터에 적합한 수확체감 모형 내 기대 매출 차이이며, 실제 광고 집행 성과 개선을 보장하지 않습니다.",
        },
        "efficientFrontier": frontier,
        "assumptionsAndDisclaimer": [
            "본 결과는 과거 관측 데이터에 Power-law 수확체감 함수를 적합한 수학적 시뮬레이션이며, 실제 광고 집행 성과가 아닙니다.",
            "매체 간 상호작용(시너지·이월 효과), 경쟁 입찰 변동, 소재 피로도는 고정 가정(ceteris paribus)을 따릅니다.",
            "표시된 95% 신뢰구간은 주간 표본 부트스트랩(B=200) 기반 추정의 불확실성 범위입니다.",
        ],
    }
