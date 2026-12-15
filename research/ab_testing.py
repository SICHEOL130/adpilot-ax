"""
AdPilot AX 2.0 — 소재 A/B 테스트 통계 분석 연구 모듈 (SciPy & statsmodels)
- 두 비율 Z-검정 (Two-Proportion Z-Test), 카이제곱 검정, 95% 신뢰구간, Cohen's h,
  사후 검정력(Achieved Power) 및 80% 검정력 달성 필요 표본 수 계산
- 무작위 배정이 확인되지 않은 관찰 데이터이므로 인과효과 단정 금지 명시
"""

from __future__ import annotations
import math
from typing import Dict, List
import numpy as np
import pandas as pd
from scipy import stats

try:
    from statsmodels.stats.proportion import proportions_ztest, proportion_effectsize
    from statsmodels.stats.power import NormalIndPower
    HAS_STATSMODELS = True
except ImportError:
    HAS_STATSMODELS = False

from data_generator import generate_research_dataset


def _two_prop_analysis(
    name_a: str,
    trials_a: int,
    succ_a: int,
    name_b: str,
    trials_b: int,
    succ_b: int,
    metric: str,
) -> Dict:
    p_a = succ_a / trials_a
    p_b = succ_b / trials_b
    diff = p_b - p_a
    rel_lift = ((p_b - p_a) / p_a) * 100.0 if p_a > 0 else None

    if HAS_STATSMODELS:
        z_stat, p_val = proportions_ztest([succ_b, succ_a], [trials_b, trials_a], alternative="two-sided")
        cohens_h = float(proportion_effectsize(p_b, p_a))
        power_calc = NormalIndPower()
        n_harm = 2.0 / (1.0 / trials_a + 1.0 / trials_b)
        achieved_power = (
            float(power_calc.power(effect_size=abs(cohens_h), nobs1=n_harm, alpha=0.05, ratio=1.0))
            if abs(cohens_h) > 1e-6
            else 0.05
        )
        req_n = (
            int(math.ceil(power_calc.solve_power(effect_size=abs(cohens_h), power=0.80, alpha=0.05, ratio=1.0)))
            if abs(cohens_h) > 1e-4
            else None
        )
        method_used = "statsmodels Two-Proportion Z-Test & NormalIndPower"
    else:
        p_pool = (succ_a + succ_b) / (trials_a + trials_b)
        se_pool = math.sqrt(p_pool * (1 - p_pool) * (1 / trials_a + 1 / trials_b))
        z_stat = diff / se_pool if se_pool > 0 else 0.0
        p_val = float(2 * (1 - stats.norm.cdf(abs(z_stat))))
        cohens_h = 2 * math.asin(math.sqrt(p_b)) - 2 * math.asin(math.sqrt(p_a))
        se_unp = math.sqrt(p_a * (1 - p_a) / trials_a + p_b * (1 - p_b) / trials_b)
        z_alpha = 1.959964
        achieved_power = (
            float(1 - stats.norm.cdf(z_alpha - abs(diff) / se_unp))
            if se_unp > 0 and abs(diff) > 0
            else 0.05
        )
        req_n = (
            int(math.ceil(((z_alpha + 0.841621) ** 2) * (p_a * (1 - p_a) + p_b * (1 - p_b)) / (diff ** 2)))
            if abs(diff) > 1e-6
            else None
        )
        method_used = "SciPy Two-Proportion Z-Test"

    se_unpooled = math.sqrt(p_a * (1 - p_a) / trials_a + p_b * (1 - p_b) / trials_b)
    ci_low = diff - 1.959964 * se_unpooled
    ci_high = diff + 1.959964 * se_unpooled

    return {
        "metric": metric,
        "groupA": {"name": name_a, "trials": int(trials_a), "successes": int(succ_a), "ratePct": round(p_a * 100.0, 3)},
        "groupB": {"name": name_b, "trials": int(trials_b), "successes": int(succ_b), "ratePct": round(p_b * 100.0, 3)},
        "absoluteDiffPctPt": round(diff * 100.0, 3),
        "relativeLiftPct": round(rel_lift, 2) if rel_lift is not None else None,
        "zStatistic": round(float(z_stat), 3),
        "pValue": round(float(p_val), 6),
        "significantAt05": bool(p_val < 0.05),
        "ci95PctPt": [round(ci_low * 100.0, 3), round(ci_high * 100.0, 3)],
        "cohensH": round(float(cohens_h), 4),
        "achievedPower": round(float(achieved_power), 4),
        "requiredSamplePerGroup80Power": req_n,
        "method": method_used,
    }


def run_ab_testing_benchmark(seed: int = 20261214) -> Dict:
    """
    90일 샘플 CSV(data/sample_ads_90d.csv)의 실제 소재 쌍에 대해 CTR/CVR 통계 검정을 수행합니다.
    """
    import os
    csv_path = os.path.join(os.path.dirname(__file__), "..", "data", "sample_ads_90d.csv")
    if os.path.exists(csv_path):
        df = pd.read_csv(csv_path)
    else:
        df = generate_research_dataset(seed)
        df["creative_name"] = df["campaign_name"]

    agg = (
        df.groupby(["channel", "campaign_name", "creative_name"], as_index=False)
        .agg({"impressions": "sum", "clicks": "sum", "conversions": "sum", "spend": "sum", "revenue": "sum"})
    )

    comparisons: List[Dict] = []
    # 같은 캠페인 내 두 소재 쌍을 자동 추출해 A/B 통계 검정 수행
    for (ch, cname), grp in agg.groupby(["channel", "campaign_name"]):
        if len(grp) >= 2:
            g = grp.sort_values("impressions", ascending=False).reset_index(drop=True)
            a, b = g.iloc[0], g.iloc[1]
            comparisons.append(
                {
                    "channel": ch,
                    "campaignName": cname,
                    "ctrTest": _two_prop_analysis(
                        a["creative_name"], a["impressions"], a["clicks"],
                        b["creative_name"], b["impressions"], b["clicks"],
                        "CTR",
                    ),
                    "cvrTest": _two_prop_analysis(
                        a["creative_name"], a["clicks"], a["conversions"],
                        b["creative_name"], b["clicks"], b["conversions"],
                        "CVR",
                    ),
                }
            )

    return {
        "statsmodelsAvailable": HAS_STATSMODELS,
        "hypotheses": {
            "null": "H₀: 동일 캠페인 내 소재 A와 소재 B의 모비율(CTR 또는 CVR)에 차이가 없다 (p_A = p_B)",
            "alternative": "H₁: 소재 A와 소재 B의 모비율에 유의한 차이가 존재한다 (p_A ≠ p_B, 양측 검정 α=0.05)",
        },
        "observationalDisclaimer": (
            "주의: 본 분석에 사용된 소재별 집계 데이터는 매체 알고리즘에 의해 노출이 자동 분배된 관찰 데이터이며 "
            "무작위 배정(RCT)이 보장되지 않습니다. 따라서 p-value < 0.05 결과가 나타나더라도 소재의 순수 인과효과로 "
            "단정할 수 없으며, 의사결정 전 매체 A/B 분할 실험(Split Test)을 통한 재검증이 필요합니다."
        ),
        "campaignCreativeComparisons": comparisons,
    }
