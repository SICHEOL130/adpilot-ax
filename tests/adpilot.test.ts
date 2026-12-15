import { describe, expect, it } from "vitest";
import {
  DEMO_DATA_SEED,
  GROUND_TRUTH_ANOMALIES,
  generateDemoAdRecords,
  getDemoCampaignSettings,
  getDemoSearchTerms,
} from "@/lib/seed-data";
import { calculateMetrics, safeDivide } from "@/lib/metrics";
import {
  DEFAULT_ANOMALY_THRESHOLDS,
  detectAnomalies,
  evaluateAnomalyDetection,
} from "@/lib/anomaly-detector";
import { auditCampaignSettings } from "@/lib/campaign-auditor";
import { analyzeSearchTerms } from "@/lib/keyword-optimizer";
import {
  createDefaultBudgetInputs,
  optimizeBudgetProposal,
  simulateBudgetAllocation,
} from "@/lib/budget-simulator";
import { generateCreativePackageDeterministic } from "@/lib/creative-engine";
import { runAgentWithTools } from "@/lib/agent-tools";
import { executeWorkflow } from "@/lib/workflow-engine";
import { generateReport, renderReportToHtml } from "@/lib/report-generator";
import { parseAdDataFile, recordsToCsv } from "@/lib/csv-parser";
import { DailyAdRecord } from "@/lib/types";

describe("AdPilot AX Core Analytics & AX Engines", () => {
  it("1. 광고 지표 계산식이 정확하고 0 나누기·결측치를 안전하게 처리한다", () => {
    const sample: DailyAdRecord[] = [
      {
        id: "t1",
        date: "2026-12-14",
        channel: "Google Ads",
        campaignId: "C1",
        campaignName: "Test",
        adGroup: "G1",
        creativeId: "CR1",
        creativeName: "Banner",
        creativeFormat: "Image",
        dailyBudget: 100000,
        spend: 100000,
        impressions: 10000,
        clicks: 250,
        conversions: 10,
        revenue: 400000,
        ga4Conversions: 10,
        ga4Revenue: 400000,
        targetRoas: 350,
        targetCpa: 12000,
      },
    ];

    const m = calculateMetrics(sample);
    expect(m.ctr).toBe(2.5);
    expect(m.cpc).toBe(400);
    expect(m.cpm).toBe(10000);
    expect(m.cpa).toBe(10000);
    expect(m.cvr).toBe(4);
    expect(m.roas).toBe(400);
    expect(m.ga4DiscrepancyPct).toBe(0);

    // 0으로 나누기 안전 검증
    expect(safeDivide(100, 0)).toBeNull();
    const zeroMetrics = calculateMetrics([
      { ...sample[0], spend: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0, ga4Conversions: 0 },
    ]);
    expect(zeroMetrics.ctr).toBeNull();
    expect(zeroMetrics.cpa).toBeNull();
    expect(zeroMetrics.roas).toBeNull();
  });

  it("2. 동일한 시드로 90일 시뮬레이션 데이터가 완벽하게 재현된다", () => {
    const a = generateDemoAdRecords(DEMO_DATA_SEED);
    const b = generateDemoAdRecords(DEMO_DATA_SEED);
    expect(a.length).toBeGreaterThan(1000);
    expect(a.length).toBe(b.length);
    expect(a[0]).toEqual(b[0]);
    expect(a[a.length - 1]).toEqual(b[b.length - 1]);
  });

  it("3. 하이브리드 이상 탐지 엔진이 의도적 이상 시나리오를 높은 정확도로 탐지한다", () => {
    const records = generateDemoAdRecords(DEMO_DATA_SEED);
    const anomalies = detectAnomalies(records, DEFAULT_ANOMALY_THRESHOLDS);

    const typesFound = new Set(anomalies.map((a) => `${a.campaignId}:${a.type}`));
    expect(typesFound.has("CMP-META-02:SPEND_SPIKE")).toBe(true);
    expect(typesFound.has("CMP-META-02:CPA_RISE")).toBe(true);
    expect(typesFound.has("CMP-NAVER-01:CONVERSION_DROP_ZERO")).toBe(true);
    expect(typesFound.has("CMP-NAVER-01:GA4_DISCREPANCY")).toBe(true);
    expect(typesFound.has("CMP-GOOGLE-02:CTR_DROP")).toBe(true);
    expect(typesFound.has("CMP-KAKAO-02:ABNORMAL_CLICK_CVR")).toBe(true);
    expect(typesFound.has("CMP-META-03:GA4_DISCREPANCY")).toBe(true);

    const bench = evaluateAnomalyDetection(
      records,
      GROUND_TRUTH_ANOMALIES,
      DEFAULT_ANOMALY_THRESHOLDS
    );
    expect(bench.recall).toBeGreaterThanOrEqual(85);
    expect(bench.precision).toBeGreaterThanOrEqual(80);
    expect(bench.falsePositiveRate).toBeLessThanOrEqual(15);
  });

  it("4. 캠페인 자동 검수가 의도된 세팅 오류를 모두 검출하고 URL 미접속을 명시한다", () => {
    const campaigns = getDemoCampaignSettings();
    const audit = auditCampaignSettings(campaigns);

    expect(audit.urlLiveCheckPerformed).toBe(false);
    const rulesFound = new Set(audit.issues.map((i) => i.ruleCode));
    expect(rulesFound.has("DATE_INVALID")).toBe(true);
    expect(rulesFound.has("DUPLICATE_NAME")).toBe(true);
    expect(rulesFound.has("UTM_MISSING")).toBe(true);
    expect(rulesFound.has("URL_SYNTAX_INVALID")).toBe(true);
    expect(rulesFound.has("CONVERSION_EVENT_MISSING")).toBe(true);
    expect(rulesFound.has("PRICE_MISMATCH")).toBe(true);
    expect(rulesFound.has("FORBIDDEN_COPY")).toBe(true);
    expect(rulesFound.has("BUDGET_ZERO")).toBe(true);
  });

  it("5. CSV 직렬화 및 업로드 파싱 후 지표가 정상적으로 재계산된다", () => {
    const csvText = [
      "date,channel,campaign_name,spend,impressions,clicks,conversions,revenue,ga4_conversions",
      "2026-12-13,Google Ads,Upload_Test_A,200000,20000,600,30,1200000,29",
      "2026-12-14,Meta Ads,Upload_Test_B,100000,10000,200,10,300000,10",
    ].join("\n");

    const buf = new TextEncoder().encode(csvText).buffer;
    const parsed = parseAdDataFile(buf, "test.csv");
    expect(parsed.rowCount).toBe(2);
    const m = calculateMetrics(parsed.records);
    expect(m.spend).toBe(300000);
    expect(m.revenue).toBe(1500000);
    expect(m.roas).toBe(500);

    const exported = recordsToCsv(parsed.records);
    expect(exported).toContain("Upload_Test_A");
  });

  it("6. AI 에이전트가 실제 분석 도구를 호출하고 승인형 조치안을 반환한다", () => {
    const records = generateDemoAdRecords(DEMO_DATA_SEED);
    const campaigns = getDemoCampaignSettings();

    const res1 = runAgentWithTools(
      "지난주보다 광고 성과가 떨어진 이유가 뭐야?",
      { records, campaigns, dataSourceMode: "demo" }
    );
    expect(res1.toolCalls.length).toBeGreaterThanOrEqual(4);
    expect(res1.sections.verifiedFacts.length).toBeGreaterThan(0);
    expect(res1.sections.dataInferences.length).toBeGreaterThan(0);
    expect(res1.sections.hypothesesToVerify.length).toBeGreaterThan(0);
    expect(res1.proposals.every((p) => p.requiresApproval === true)).toBe(true);

    const res2 = runAgentWithTools(
      "광고비 100만 원을 추가한다면 어떻게 배분하는 게 좋을까?",
      { records, campaigns, dataSourceMode: "demo" }
    );
    expect(
      res2.toolCalls.some((t) => t.toolName === "simulate_extra_budget")
    ).toBe(true);
  });

  it("7. 검색어 추천, 예산 시뮬레이터, 크리에이티브 검수, 워크플로우 및 리포트가 정상 작동한다", () => {
    const records = generateDemoAdRecords(DEMO_DATA_SEED);
    const campaigns = getDemoCampaignSettings();
    const keywords = analyzeSearchTerms(getDemoSearchTerms());
    expect(keywords.some((k) => k.action === "ADD_EXACT")).toBe(true);
    expect(keywords.some((k) => k.action === "EXCLUDE_NEGATIVE")).toBe(true);

    const baseAlloc = createDefaultBudgetInputs(records);
    const optAlloc = optimizeBudgetProposal(
      records,
      baseAlloc.reduce((a, b) => a + b.currentBudget, 0) + 1000000
    );
    const sim = simulateBudgetAllocation(records, optAlloc);
    expect(sim.totalProjectedRevenue).toBeGreaterThan(0);
    expect(sim.isSimulationNotice).toContain("단순 시뮬레이션");

    const creative = generateCreativePackageDeterministic({
      productName: "루미에르 크림",
      productDescription: "민감 피부 저자극 보습 장벽 케어 크림",
      price: 49000,
      discountPrice: 42000,
      targetAudience: "2030 여성",
      objective: "Conversion",
      tone: "신뢰/전문",
      brandGuideKeywords: ["저자극"],
      forbiddenWords: ["완치", "100%"],
      channels: ["Google Ads", "Meta Ads", "Naver Search", "Kakao Moment"],
    });
    expect(creative.channelCopies.length).toBe(4);
    expect(creative.abTestVariants.length).toBe(3);
    expect(creative.overallStatus).toBe("pass");

    const wfRun = executeWorkflow({
      workflowType: "DAILY_MONITORING_PIPELINE",
      records,
      campaigns,
      dataSourceMode: "demo",
    });
    expect(wfRun.status).toBe("success");
    expect(wfRun.steps.length).toBeGreaterThanOrEqual(4);

    const anomalies = detectAnomalies(records);
    const audit = auditCampaignSettings(campaigns);
    const report = generateReport({
      type: "weekly",
      records,
      anomalies,
      auditSummary: audit,
      dataSourceMode: "demo",
    });
    const html = renderReportToHtml(report);
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("Executive Summary");
  });
});
