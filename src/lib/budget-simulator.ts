import {
  AdChannel,
  BudgetAllocationInput,
  BudgetSimulationChannelResult,
  BudgetSimulationResult,
  DailyAdRecord,
} from "./types";
import { aggregateByChannel, roundTo, safeDivide } from "./metrics";

/**
 * 매체별 수확체감(Diminishing Returns) 탄력성 계수 (과거 데이터 기반 단순 추정용)
 * beta < 1 일수록 예산 증액 시 한계 효율이 완만하게 감소함을 모델링합니다.
 */
const CHANNEL_ELASTICITY: Record<AdChannel, number> = {
  "Google Ads": 0.84,
  "Meta Ads": 0.81,
  "Naver Search": 0.78,
  "Kakao Moment": 0.75,
};

export function createDefaultBudgetInputs(
  records: DailyAdRecord[]
): BudgetAllocationInput[] {
  const summaries = aggregateByChannel(records);
  return summaries.map((ch) => ({
    channel: ch.channel,
    currentBudget: ch.spend,
    proposedBudget: ch.spend,
    minBudget: Math.round(ch.spend * 0.4),
    maxBudget: Math.round(ch.spend * 2.2),
  }));
}

/**
 * 과거 성과 데이터 기반 단순 예산 배분 시뮬레이터
 * Projected Conversions = Baseline Conversions * (Proposed / Current) ^ beta
 * 실제 광고 성과를 보장하지 않는 참고용 모델임을 결과에 명시합니다.
 */
export function simulateBudgetAllocation(
  records: DailyAdRecord[],
  allocations: BudgetAllocationInput[]
): BudgetSimulationResult {
  const summaries = aggregateByChannel(records);
  const summaryMap = new Map(summaries.map((s) => [s.channel, s]));

  const channelResults: BudgetSimulationChannelResult[] = [];
  let totalCurrentBudget = 0;
  let totalProposedBudget = 0;
  let totalBaselineConversions = 0;
  let totalProjectedConversions = 0;
  let totalBaselineRevenue = 0;
  let totalProjectedRevenue = 0;

  for (const alloc of allocations) {
    const base = summaryMap.get(alloc.channel);
    const currentBudget = Math.max(0, alloc.currentBudget);
    const proposedBudget = Math.max(0, alloc.proposedBudget);
    const beta = CHANNEL_ELASTICITY[alloc.channel] ?? 0.8;

    const baseConv = base?.conversions ?? 0;
    const baseRev = base?.revenue ?? 0;
    const aov = baseConv > 0 ? baseRev / baseConv : 75000;

    let projectedConv = 0;
    if (currentBudget > 0 && proposedBudget > 0 && baseConv > 0) {
      const ratio = proposedBudget / currentBudget;
      projectedConv = Math.round(baseConv * Math.pow(ratio, beta));
    }
    const projectedRev = Math.round(projectedConv * aov);

    totalCurrentBudget += currentBudget;
    totalProposedBudget += proposedBudget;
    totalBaselineConversions += baseConv;
    totalProjectedConversions += projectedConv;
    totalBaselineRevenue += baseRev;
    totalProjectedRevenue += projectedRev;

    channelResults.push({
      channel: alloc.channel,
      currentBudget,
      proposedBudget,
      budgetDeltaPct:
        roundTo(
          safeDivide((proposedBudget - currentBudget) * 100, currentBudget),
          1
        ) ?? 0,
      baselineConversions: baseConv,
      projectedConversions: projectedConv,
      baselineRevenue: baseRev,
      projectedRevenue: projectedRev,
      baselineCpa: roundTo(safeDivide(currentBudget, baseConv), 0),
      projectedCpa: roundTo(safeDivide(proposedBudget, projectedConv), 0),
      baselineRoas: roundTo(safeDivide(baseRev * 100, currentBudget), 1),
      projectedRoas: roundTo(safeDivide(projectedRev * 100, proposedBudget), 1),
    });
  }

  const baselineRoas = roundTo(
    safeDivide(totalBaselineRevenue * 100, totalCurrentBudget),
    1
  );
  const projectedRoas = roundTo(
    safeDivide(totalProjectedRevenue * 100, totalProposedBudget),
    1
  );

  // AI/규칙 기반 추천 요약
  const bestChannel = [...channelResults].sort(
    (a, b) => (b.baselineRoas ?? 0) - (a.baselineRoas ?? 0)
  )[0];
  const worstChannel = [...channelResults].sort(
    (a, b) => (a.baselineRoas ?? 9999) - (b.baselineRoas ?? 9999)
  )[0];

  const roasDiff =
    projectedRoas !== null && baselineRoas !== null
      ? roundTo(projectedRoas - baselineRoas, 1)
      : 0;

  const aiRecommendationSummary = bestChannel
    ? `과거 데이터 기준 효율이 가장 높은 ${bestChannel.channel}(기존 ROAS ${bestChannel.baselineRoas ?? "—"}%) 비중을 확대하고, 효율이 낮은 ${worstChannel?.channel ?? "하위 매체"}(기존 ROAS ${worstChannel?.baselineRoas ?? "—"}%) 비중을 제약 범위 내 조정할 때 예상 통합 ROAS는 ${projectedRoas ?? "—"}%(기존 대비 ${roasDiff && roasDiff > 0 ? "+" : ""}${roasDiff ?? 0}%p)로 추정됩니다.`
    : "매체 데이터가 부족하여 예산 시뮬레이션 요약을 생성할 수 없습니다.";

  return {
    isSimulationNotice:
      "본 결과는 과거 성과 데이터와 수확체감 지수(β=0.75~0.84)에 기반한 단순 시뮬레이션이며, 실제 광고 경매 환경 및 계절성에 따라 성과가 달라질 수 있습니다.",
    totalCurrentBudget,
    totalProposedBudget,
    totalBaselineConversions,
    totalProjectedConversions,
    totalBaselineRevenue,
    totalProjectedRevenue,
    baselineRoas,
    projectedRoas,
    baselineCpa: roundTo(
      safeDivide(totalCurrentBudget, totalBaselineConversions),
      0
    ),
    projectedCpa: roundTo(
      safeDivide(totalProposedBudget, totalProjectedConversions),
      0
    ),
    channels: channelResults,
    aiRecommendationSummary,
  };
}

/**
 * 추가 예산 또는 동일 예산 내에서 ROAS를 높이는 자동 추천 배분안 생성
 */
export function optimizeBudgetProposal(
  records: DailyAdRecord[],
  totalTargetBudget: number
): BudgetAllocationInput[] {
  const baseInputs = createDefaultBudgetInputs(records);
  const summaries = aggregateByChannel(records);
  const summaryMap = new Map(summaries.map((s) => [s.channel, s]));

  // 각 매체의 ROAS * elasticity 가중치 기반 배분 (최소/최대 제약 준수)
  const weights = baseInputs.map((b) => {
    const s = summaryMap.get(b.channel);
    const roas = Math.max(100, s?.roas ?? 250);
    const beta = CHANNEL_ELASTICITY[b.channel] ?? 0.8;
    return {
      ...b,
      score: Math.pow(roas, 1.35) * beta * Math.sqrt(Math.max(1, b.currentBudget)),
    };
  });

  const totalScore = weights.reduce((acc, w) => acc + w.score, 0) || 1;
  return weights.map((w) => {
    const raw = (w.score / totalScore) * totalTargetBudget;
    const clamped = Math.max(
      Math.round(w.currentBudget * 0.5),
      Math.min(Math.round(w.currentBudget * 1.9), Math.round(raw))
    );
    return {
      channel: w.channel,
      currentBudget: w.currentBudget,
      proposedBudget: clamped,
      minBudget: w.minBudget,
      maxBudget: Math.max(w.maxBudget, clamped),
    };
  });
}
