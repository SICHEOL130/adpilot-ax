/**
 * 실시간 소재 A/B 테스트 통계 검정 모듈 (Two-Proportion Z-Test, 95% CI, Cohen's h, Power & Sample Size)
 * 주의: 무작위 배정(RCT)이 확인되지 않은 관찰 데이터에서는 통계적 유의성이 곧 인과효과를 의미하지 않음을 명시합니다.
 */

export interface AbGroupInput {
  name: string;
  trials: number; // 노출(CTR 검정) 또는 클릭(CVR 검정)
  successes: number; // 클릭(CTR 검정) 또는 전환(CVR 검정)
}

export interface AbTestResult {
  metricLabel: "CTR" | "CVR";
  groupA: AbGroupInput & { rate: number };
  groupB: AbGroupInput & { rate: number };
  nullHypothesis: string;
  altHypothesis: string;
  absoluteDiff: number; // pB - pA (fraction)
  relativeLiftPct: number | null; // ((pB - pA) / pA) * 100
  zStatistic: number;
  pValue: number;
  isSignificantAt05: boolean;
  ci95Low: number; // fraction
  ci95High: number; // fraction
  cohensH: number;
  effectSizeLabel: "미미함 (Negligible)" | "작음 (Small)" | "중간 (Medium)" | "큼 (Large)";
  achievedPower: number; // 0 ~ 1
  requiredSamplePerGroup80Power: number | null;
  observationalWarning: string;
}

/**
 * 표준정규분포 누적분포함수 CDF 근사 (Abramowitz & Stegun 7.1.26, 최대 오차 < 1.5e-7)
 */
export function normalCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.sqrt(2);
  const t = 1.0 / (1.0 + 0.3275911 * absX);
  const y =
    1.0 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t) *
      Math.exp(-absX * absX);
  return 0.5 * (1.0 + sign * y);
}

/** Conservative normal-approximation gate: observed and pooled expected successes/failures >= 10 per group. */
export function validateAbGroups(groupA: AbGroupInput, groupB: AbGroupInput): string | null {
  for (const g of [groupA, groupB]) {
    if (!Number.isSafeInteger(g.trials) || g.trials <= 0 || !Number.isSafeInteger(g.successes) || g.successes < 0 || g.successes > g.trials) {
      return `소재 '${g.name}': 시행 수는 양의 정수, 성공 수는 0 이상 시행 수 이하의 정수여야 합니다. 중복·분수 전환 집계는 이 비율 검정에 사용할 수 없습니다.`;
    }
  }
  const pooled = (groupA.successes + groupB.successes) / (groupA.trials + groupB.trials);
  for (const g of [groupA, groupB]) {
    if (Math.min(g.successes, g.trials - g.successes, g.trials * pooled, g.trials * (1 - pooled)) < 10) {
      return `소재 '${g.name}': 성공·실패의 관측 및 합동 기대 빈도가 각각 10건 이상이어야 합니다. 표본 부족으로 Z 검정을 보류합니다. 데이터를 더 확보하거나 별도의 정확 검정을 사용하세요.`;
    }
  }
  return null;
}

export function runTwoProportionZTest(
  groupA: AbGroupInput,
  groupB: AbGroupInput,
  metricLabel: "CTR" | "CVR"
): AbTestResult {
  const validationError = validateAbGroups(groupA, groupB);
  if (validationError) throw new Error(validationError);
  const nA = groupA.trials;
  const nB = groupB.trials;
  const xA = groupA.successes;
  const xB = groupB.successes;

  const pA = xA / nA;
  const pB = xB / nB;
  const diff = pB - pA;
  const relativeLiftPct = pA > 0 ? ((pB - pA) / pA) * 100 : null;

  // 합동 비율 (Pooled proportion) 기반 양측 Two-Proportion Z-test
  const pPool = (xA + xB) / (nA + nB);
  const sePool = Math.sqrt(pPool * (1 - pPool) * (1 / nA + 1 / nB));
  const zStatistic = sePool > 0 ? diff / sePool : 0;
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(zStatistic)))));

  // 비합동 표준오차 (Unpooled SE) 기반 95% 신뢰구간
  const seUnpooled = Math.sqrt((pA * (1 - pA)) / nA + (pB * (1 - pB)) / nB);
  const zAlpha = 1.959963984540054;
  const ci95Low = diff - zAlpha * seUnpooled;
  const ci95High = diff + zAlpha * seUnpooled;

  // Cohen's h 효과 크기
  const cohensH = 2 * Math.asin(Math.sqrt(pB)) - 2 * Math.asin(Math.sqrt(pA));
  const absH = Math.abs(cohensH);
  const effectSizeLabel =
    absH >= 0.8
      ? "큼 (Large)"
      : absH >= 0.5
        ? "중간 (Medium)"
        : absH >= 0.2
          ? "작음 (Small)"
          : "미미함 (Negligible)";

  // 사후 검정력 (Achieved Power, alpha=0.05 양측)
  let achievedPower = 0.05;
  if (seUnpooled > 0 && Math.abs(diff) > 0) {
    const zEffect = Math.abs(diff) / seUnpooled;
    achievedPower =
      1 - normalCdf(zAlpha - zEffect) + normalCdf(-zAlpha - zEffect);
    achievedPower = Math.min(1, Math.max(0, achievedPower));
  }

  // 검정력 80% (beta=0.20, zBeta=0.8416) 달성을 위한 그룹당 필요 표본 수
  let requiredSamplePerGroup80Power: number | null = null;
  if (Math.abs(diff) > 1e-6) {
    const zBeta = 0.8416212335729143;
    const pBar = (pA + pB) / 2;
    const num = Math.pow(
      zAlpha * Math.sqrt(2 * pBar * (1 - pBar)) +
        zBeta * Math.sqrt(pA * (1 - pA) + pB * (1 - pB)),
      2
    );
    requiredSamplePerGroup80Power = Math.ceil(num / (diff * diff));
  }

  return {
    metricLabel,
    groupA: { ...groupA, trials: nA, successes: xA, rate: pA },
    groupB: { ...groupB, trials: nB, successes: xB, rate: pB },
    nullHypothesis: `H₀: 두 소재의 모비율(${metricLabel})에 차이가 없다 (p_A = p_B)`,
    altHypothesis: `H₁: 두 소재의 모비율(${metricLabel})에 통계적으로 유의한 차이가 있다 (p_A ≠ p_B)`,
    absoluteDiff: diff,
    relativeLiftPct,
    zStatistic,
    pValue,
    isSignificantAt05: pValue < 0.05,
    ci95Low,
    ci95High,
    cohensH,
    effectSizeLabel,
    achievedPower,
    requiredSamplePerGroup80Power,
    observationalWarning:
      "주의: 본 광고 소재 데이터는 무작위 배정(Randomized Controlled Trial)이 검증되지 않은 관찰 데이터(매체 알고리즘 자동 배분 포함)입니다. p-value < 0.05는 관측 비율의 통계적 차이를 의미할 뿐, 순수 소재에 의한 인과효과로 단정할 수 없으며 실제 의사결정 전 통제된 A/B 분할 실험이 필요합니다.",
  };
}
