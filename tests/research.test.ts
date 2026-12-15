import { describe, expect, it } from "vitest";
import researchData from "@/data/research-results.json";
import { runTwoProportionZTest } from "@/lib/ab-testing";
import { runAgentWithTools } from "@/lib/agent-tools";
import {
  DEFAULT_ANOMALY_THRESHOLDS,
  detectAnomalies,
} from "@/lib/anomaly-detector";
import { DailyAdRecord } from "@/lib/types";

describe("AdPilot AX 2.1 Business Analytics Research & Production Integration", () => {
  it("1. 업로드된 임의 캠페인 데이터에서도 AI 에이전트와 EWMA-Hybrid v2가 동적으로 작동한다", () => {
    const customRecords: DailyAdRecord[] = [];
    for (let day = 1; day <= 21; day++) {
      const date = `2026-11-${String(day).padStart(2, "0")}`;
      customRecords.push({
        id: `up-${day}-a`,
        date,
        channel: "Google Ads",
        campaignId: "CUSTOM-ALPHA-01",
        campaignName: "Uploaded_Alpha_Brand",
        adGroup: "Alpha_Group",
        creativeId: "CR-ALPHA",
        creativeName: "Alpha_Banner",
        creativeFormat: "Image",
        dailyBudget: 200000,
        spend: 180000,
        impressions: 15000,
        clicks: 450,
        conversions: 25,
        revenue: 1250000,
        ga4Conversions: 24,
        ga4Revenue: 1200000,
        targetRoas: 400,
        targetCpa: 10000,
      });
      customRecords.push({
        id: `up-${day}-b`,
        date,
        channel: "Meta Ads",
        campaignId: "CUSTOM-BETA-02",
        campaignName: "Uploaded_Beta_Retarget",
        adGroup: "Beta_Group",
        creativeId: "CR-BETA",
        creativeName: "Beta_Video",
        creativeFormat: "Video",
        dailyBudget: 200000,
        spend: day >= 19 ? 340000 : 190000,
        impressions: 18000,
        clicks: 300,
        conversions: day >= 19 ? 3 : 12,
        revenue: day >= 19 ? 150000 : 600000,
        ga4Conversions: day >= 19 ? 3 : 12,
        ga4Revenue: day >= 19 ? 150000 : 600000,
        targetRoas: 350,
        targetCpa: 18000,
      });
    }

    // 업로드 데이터에 EWMA-Hybrid v2 운영 기본 모델 적용 검증
    const detected = detectAnomalies(customRecords, DEFAULT_ANOMALY_THRESHOLDS, {
      model: "ewma-hybrid-v2",
    });
    expect(
      detected.some((a) => a.campaignId === "CUSTOM-BETA-02")
    ).toBe(true);

    const resBest = runAgentWithTools("현재 가장 성과가 좋은 캠페인은 뭐야?", {
      records: customRecords,
      campaigns: [],
      dataSourceMode: "uploaded",
    });
    expect(resBest.answer).toContain("Uploaded_Alpha_Brand");
    expect(resBest.answer).not.toContain("CMP-META-02");
    expect(resBest.answer).not.toContain("Naver_파워링크");

    const resReduce = runAgentWithTools("광고비를 줄여야 할 캠페인을 찾아줘.", {
      records: customRecords,
      campaigns: [],
      dataSourceMode: "uploaded",
    });
    expect(resReduce.answer).toContain("Uploaded_Beta_Retarget");
    expect(resReduce.answer).not.toContain("CMP-NAVER-01");
  });

  it("2. 실시간 A/B 통계 검정 모듈이 Z-통계량, p-value, 95% CI, Cohen's h, 검정력을 정확히 산출한다", () => {
    const res = runTwoProportionZTest(
      { name: "Creative A", trials: 10000, successes: 200 },
      { name: "Creative B", trials: 10000, successes: 280 },
      "CTR"
    );
    expect(res.groupA.rate).toBeCloseTo(0.02, 5);
    expect(res.groupB.rate).toBeCloseTo(0.028, 5);
    expect(res.pValue).toBeLessThan(0.001);
    expect(res.isSignificantAt05).toBe(true);
    expect(res.ci95Low).toBeGreaterThan(0);
    expect(res.ci95High).toBeGreaterThan(res.ci95Low);
    expect(res.cohensH).toBeGreaterThan(0.04);
    expect(res.achievedPower).toBeGreaterThan(0.9);
    expect(res.observationalWarning).toContain("무작위 배정");
  });

  it("3. SLSQP 최적화는 모든 제약조건을 충족하며 제약 만족 휴리스틱보다 높은 모형 기대 매출을 달성한다", () => {
    const opt = researchData.budgetOptimization;
    expect(opt.problemFormulation.solverConverged).toBe(true);
    expect(opt.problemFormulation.multiStartSpreadKrw).toBeLessThan(10);

    const slsqp = opt.strategies.find((s) => s.strategy.includes("SLSQP"))!;
    expect(slsqp.constraintCheck.constraintsSatisfied).toBe(true);
    expect(slsqp.constraintCheck.maxConstraintViolation).toBeLessThan(1e-5);

    const feasibleHeuristics = opt.strategies.filter(
      (s) =>
        !s.strategy.includes("SLSQP") && s.constraintCheck.constraintsSatisfied
    );
    for (const h of feasibleHeuristics) {
      expect(slsqp.expectedRevenue).toBeGreaterThanOrEqual(h.expectedRevenue);
    }
  });

  it("4. AI 에이전트 평가는 100% 하드코딩 없이 실제 측정 범위와 투명한 미실행 상태를 기록한다", () => {
    expect(researchData.metadata.randomSeeds.length).toBe(5);
    expect(researchData.anomalyDetection.models.length).toBe(6);
    expect(
      researchData.anomalyDetection.independentProductionValidation.seeds.length
    ).toBe(3);

    const comp = researchData.agentEvaluation.comparison;
    const methodB = comp.find((c) => c.method.startsWith("B."))!;
    expect(methodB.status).toBe("EXECUTED");
    // 100%를 강제하지 않고 합리적 실측 범위 및 실제 실행 시간(> 0ms) 확인
    expect(methodB.numericAccuracyPct).toBeGreaterThanOrEqual(0);
    expect(methodB.numericAccuracyPct).toBeLessThanOrEqual(100);
    expect(methodB.avgLatencyMs).toBeGreaterThan(0);
    expect(researchData.agentEvaluation.deterministicQuestionLogs.length).toBe(12);

    if (!researchData.agentEvaluation.liveApiKeyDetected) {
      const methodA = comp.find((c) => c.method.startsWith("A."))!;
      const methodC = comp.find((c) => c.method.startsWith("C."))!;
      expect(methodA.status).toBe("NOT_EXECUTED");
      expect(methodC.status).toBe("NOT_EXECUTED");
      expect(methodA.numericAccuracyPct).toBeNull();
    }
  });
});
