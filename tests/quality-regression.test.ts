import { describe, it, expect } from "vitest";
import {
  parseAdDataRows,
  parseAdDataFile,
  recordsToCsv,
  recordsToXlsxBuffer,
} from "@/lib/csv-parser";
import { runAgentWithTools } from "@/lib/agent-tools";
import { generateReport, renderReportToHtml } from "@/lib/report-generator";
import { auditCampaignSettings } from "@/lib/campaign-auditor";
import { executeWorkflow, WORKFLOW_DEFINITIONS } from "@/lib/workflow-engine";
import { runTwoProportionZTest, validateAbGroups } from "@/lib/ab-testing";
import { generateDemoAdRecords, getDemoCampaignSettings } from "@/lib/seed-data";
import {
  calculateMetrics,
  evaluatePeriodComparisonCoverage,
} from "@/lib/metrics";
import { detectAnomalies } from "@/lib/anomaly-detector";
import { getResearchSummary, TS_VALIDATION_JSON } from "@/lib/research-metrics";

const row = (channel: string, extra: Record<string, unknown> = {}) => ({
  date: "2026-12-14", channel, campaign_name: "winter", spend: 100000,
  impressions: 10000, clicks: 100, conversions: 5, revenue: 400000, ...extra,
});
const ctx = (records: ReturnType<typeof parseAdDataRows>["records"]) => ({ records, campaigns: [], dataSourceMode: "uploaded" as const });

describe("Portfolio quality regressions", () => {
  it("rejects unknown or missing channels without Google fallback", () => {
    const r = parseAdDataRows([row("TikTok"), row(""), row("Google Ads"), row("constructor")], "test.csv");
    expect(r.skippedRows).toBe(3);
    expect(r.records.map(x => x.channel)).toEqual(["Google Ads"]);
  });
  it("does not infer Instagram from a campaign or creative name", () => {
    const r = parseAdDataRows([row("Meta Ads", {campaign_name: "Instagram promo"}), row("Google Ads", {campaign_name: "Instagram promo"})], "test.csv");
    expect(runAgentWithTools("인스타그램 광고 성과 알려줘", ctx(r.records)).answer).toContain("분리되어 있지 않습니다");
  });
  it("uses explicit subchannel and preserves it on CSV round trip", () => {
    const r = parseAdDataRows([row("Meta Ads", {sub_channel: "Instagram"}), row("Facebook"), row("Meta Ads", {campaign_name: "Instagram promo", revenue: 900000})], "test.csv");
    const again = parseAdDataFile(new TextEncoder().encode(recordsToCsv(r.records)).buffer, "roundtrip.csv");
    expect(again.records.map(x => x.subChannel)).toEqual(["Instagram", "Facebook", undefined]);
    expect(runAgentWithTools("인스타그램 광고 성과 알려줘", ctx(again.records)).answer).toContain("ROAS는 **400%**");
  });
  it("rejects conflicting subchannel and parent channel", () => {
    const r = parseAdDataRows([row("Instagram", {sub_channel: "Facebook"}), row("Google Ads", {sub_channel: "Instagram"}), row("Meta Ads")], "test.csv");
    expect(r.skippedRows).toBe(2);
  });
  it("preserves distinct long campaign names", () => {
    const r = parseAdDataRows([row("Google Ads", {campaign_name: "01234567890123456789a"}), row("Google Ads", {campaign_name: "01234567890123456789b"})], "test.csv");
    expect(new Set(r.records.map(x => x.campaignId)).size).toBe(2);
  });
  it("suppresses period changes and audit claims for incomplete uploaded reports", () => {
    const records = parseAdDataRows([row("Google Ads"), row("Google Ads", {date: "2026-12-07"})], "test.csv").records;
    const r = generateReport({type: "weekly", records, anomalies: [], auditSummary: auditCampaignSettings([]), dataSourceMode: "uploaded"});
    expect(r.periodComparison.spendChangePct).toBeNull();
    expect(r.executiveSummary).toContain("변화율은 산출하지 않았습니다");
    expect(r.executiveSummary).toContain("세팅 검수는 수행하지 않았습니다");
  });
  it("skips configuration-dependent workflows without uploaded configuration", () => {
    const records = parseAdDataRows([row("Google Ads")], "test.csv").records;
    for (const workflowType of ["CAMPAIGN_QA_PIPELINE", "CREATIVE_COMPLIANCE_PIPELINE"] as const) {
      const r = executeWorkflow({workflowType, records, campaigns: [], dataSourceMode: "uploaded"});
      expect(r.status).toBe("partial");
      expect(r.processedItems).toBe(0);
    }
  });
  it("preserves sub_channel and metrics across real Excel (.xlsx) export and upload round trip", () => {
    const parsed = parseAdDataRows(
      [
        row("Meta Ads", { sub_channel: "Instagram", spend: 200000, impressions: 10000, clicks: 250, conversions: 10, revenue: 800000 }),
        row("Facebook", { spend: 100000, impressions: 5000, clicks: 100, conversions: 5, revenue: 300000 }),
      ],
      "source.csv"
    );
    const xlsxBuf = recordsToXlsxBuffer(parsed.records);
    const reParsed = parseAdDataFile(xlsxBuf, "roundtrip.xlsx");
    expect(reParsed.rowCount).toBe(2);
    expect(reParsed.records.map((x) => x.subChannel)).toEqual(["Instagram", "Facebook"]);
    const m = calculateMetrics(reParsed.records);
    expect(m.spend).toBe(300000);
    expect(m.revenue).toBe(1100000);
    expect(m.roas).toBe(366.7);
    expect(m.cpa).toBe(20000);
  });
  it("preserves Korean text in UTF-8 CSV files without BOM", () => {
    const noBomCsv = [
      "date,channel,sub_channel,campaign_name,creative_name,spend,impressions,clicks,conversions,revenue",
      "2026-12-14,Meta Ads,Instagram,IG_겨울프로모션_캠페인,IG_릴스_A,200000,10000,300,10,800000",
    ].join("\n");
    const parsed = parseAdDataFile(
      new TextEncoder().encode(noBomCsv).buffer,
      "korean_no_bom.csv"
    );
    expect(parsed.rowCount).toBe(1);
    expect(parsed.records[0].campaignName).toBe("IG_겨울프로모션_캠페인");
    expect(parsed.records[0].creativeName).toBe("IG_릴스_A");
    expect(parsed.records[0].subChannel).toBe("Instagram");
  });
});



describe("Complete-version input and workflow regressions", () => {
  it("rejects malformed numeric cells across all supplied metric fields instead of replacing them with zero", () => {
    const invalid = [
      { spend: "abc" }, { spend: "12,34" }, { spend: "1 2" },
      { revenue: "2만원" }, { daily_budget: "bad" }, { impressions: "1.5" },
      { clicks: "100%" }, { conversions: "NaN" }, { ga4_revenue: Infinity },
      { ga4_conversions: -1 }, { target_roas: "x" }, { target_cpa: 0 }, { spend: -1 },
    ];
    const parsed = parseAdDataRows([...invalid.map(x => row("Google Ads", x)), row("Google Ads")], "bad.csv");
    expect(parsed.skippedRows).toBe(invalid.length);
    expect(parsed.warnings.length).toBe(invalid.length);
    expect(parsed.rowCount).toBe(1);
    expect(calculateMetrics(parsed.records).spend).toBe(100000);
  });
  it("preserves properly formatted numbers and legitimate fractional conversions", () => {
    const parsed = parseAdDataRows([row("Google Ads", {spend: "₩100,000", revenue: "400,000원", target_roas: "350%", conversions: 5.5})], "valid.csv");
    expect(parsed.records[0].spend).toBe(100000);
    expect(parsed.records[0].conversions).toBe(5.5);
    expect(parsed.records[0].targetRoas).toBe(350);
    expect(parsed.warnings).toEqual([]);
  });
  it("rejects CTR > 100 percent, zero impressions with clicks and all-invalid files", () => {
    const parsed = parseAdDataRows([row("Google Ads", {impressions: 10, clicks: 20}), row("Google Ads", {impressions: 0, clicks: 1}), row("Google Ads")], "bad-ctr.csv");
    expect(parsed.skippedRows).toBe(2);
    expect(parsed.warnings.every(w => w.includes("클릭수가 노출수를 초과"))).toBe(true);
    expect(calculateMetrics(parsed.records).ctr).toBe(1);
    expect(() => parseAdDataRows([row("Google Ads", {spend: "invalid"})], "bad.csv")).toThrow("광고비");
  });
  it("holds sparse or invalid A/B tests without silently rounding counts", () => {
    const a = {name: "A", trials: 100, successes: 2};
    const b = {name: "B", trials: 100, successes: 4};
    expect(validateAbGroups(a, b)).toContain("표본 부족");
    expect(() => runTwoProportionZTest(a,b,"CTR")).toThrow("표본 부족");
    for (const invalid of [{trials: 0, successes: 0}, {trials: 100, successes: 101}, {trials: 100, successes: 10.5}, {trials: 100, successes: 100}]) {
      expect(validateAbGroups({name: "A", ...invalid}, b)).not.toBeNull();
    }
  });
  it("keeps valid A/B tests dynamic and produces the expected significant result", () => {
    const a = {name: "A", trials: 10000, successes: 200};
    const b = {name: "B", trials: 10000, successes: 280};
    expect(validateAbGroups(a, b)).toBeNull();
    const res = runTwoProportionZTest(a,b,"CTR");
    expect(res.groupB.rate).toBeCloseTo(0.028, 5);
    expect(res.pValue).toBeLessThan(0.001);
    expect(runTwoProportionZTest(a,{...b,successes:200},"CTR").pValue).toBeGreaterThan(0.99);
  });
  it("marks missing configuration as skipped and the daily workflow as partial, including report export", () => {
    const records = parseAdDataRows([row("Google Ads")], "test.csv").records;
    const run = executeWorkflow({workflowType:"DAILY_MONITORING_PIPELINE", records, campaigns: [], dataSourceMode:"uploaded"});
    expect(run.status).toBe("partial");
    expect(run.steps.find(s => s.stepName.includes("설정 연동"))?.status).toBe("skipped");
    expect(run.summary).toContain("설정 미검수");
    expect(run.steps.some(s => s.stepName.includes("EWMA-Hybrid v2"))).toBe(true);
    const report = generateReport({type:"daily",records,anomalies:[],auditSummary:auditCampaignSettings([]),dataSourceMode:"uploaded"});
    expect(renderReportToHtml(report)).toContain("설정 미검수: 데이터 없음");
  });
  it("keeps normal demo automation operational with current model labeling", () => {
    const run = executeWorkflow({workflowType:"DAILY_MONITORING_PIPELINE", records:generateDemoAdRecords(), campaigns:getDemoCampaignSettings(), dataSourceMode:"demo"});
    expect(run.status).toBe("success");
    expect(run.steps.some(s => s.status === "skipped")).toBe(false);
    expect(WORKFLOW_DEFINITIONS[0].description).toContain("EWMA-Hybrid v2");
  });
  it("distinguishes measured GA4 conversions and revenue independently without claiming full measurement", () => {
    const fallbackParsed = parseAdDataRows([row("Google Ads", {conversions: 12, revenue: 1200000})], "no_ga4.csv");
    expect(fallbackParsed.records[0].ga4ConversionsSource).toBe("fallback");
    expect(fallbackParsed.records[0].ga4RevenueSource).toBe("fallback");
    const fallbackMetrics = calculateMetrics(fallbackParsed.records);
    expect(fallbackMetrics.ga4ConversionsStatus).toBe("fallback");
    expect(fallbackMetrics.ga4RevenueStatus).toBe("fallback");
    expect(fallbackMetrics.ga4MeasurementStatus).toBe("fallback");
    expect(fallbackMetrics.ga4DiscrepancyPct).toBeNull();

    // GA4 전환수만 제공되고 GA4 매출은 미제공인 경우: 전체가 측정값인 것처럼 처리하지 않음
    const partialOnlyConv = parseAdDataRows([
      row("Google Ads", {conversions: 12, revenue: 1200000, ga4_conversions: 10}),
    ], "only_conv_ga4.csv");
    expect(partialOnlyConv.records[0].ga4ConversionsSource).toBe("measured");
    expect(partialOnlyConv.records[0].ga4RevenueSource).toBe("fallback");
    const partialMetrics = calculateMetrics(partialOnlyConv.records);
    expect(partialMetrics.ga4ConversionsStatus).toBe("measured");
    expect(partialMetrics.ga4RevenueStatus).toBe("fallback");
    expect(partialMetrics.ga4MeasurementStatus).toBe("mixed");
    expect(partialMetrics.ga4DiscrepancyPct).toBe(20);

    const measuredParsed = parseAdDataRows([row("Google Ads", {conversions: 12, revenue: 1200000, ga4_conversions: 10, ga4_revenue: 1000000})], "with_ga4.csv");
    expect(measuredParsed.records[0].ga4ConversionsSource).toBe("measured");
    expect(measuredParsed.records[0].ga4RevenueSource).toBe("measured");
    expect(calculateMetrics(measuredParsed.records).ga4MeasurementStatus).toBe("measured");
  });

  it("preserves GA4 measured vs fallback sources across CSV and Excel download/re-upload round trips", () => {
    const initial = parseAdDataRows([
      row("Google Ads", {date: "2026-11-01", conversions: 12, revenue: 1200000, ga4_conversions: 10, ga4_revenue: 1000000}),
      row("Meta Ads", {date: "2026-11-02", conversions: 20, revenue: 2000000, ga4_conversions: 18}),
      row("Naver Search", {date: "2026-11-03", conversions: 15, revenue: 1500000}),
    ], "origin.csv").records;

    // CSV 왕복
    const csvBuf = new TextEncoder().encode(recordsToCsv(initial)).buffer;
    const csvAgain = parseAdDataFile(csvBuf, "roundtrip_ga4.csv").records;
    expect(csvAgain.map(r => [r.ga4ConversionsSource, r.ga4RevenueSource])).toEqual([
      ["measured", "measured"],
      ["measured", "fallback"],
      ["fallback", "fallback"],
    ]);

    // Excel (.xlsx) 왕복
    const xlsxBuf = recordsToXlsxBuffer(initial);
    const xlsxAgain = parseAdDataFile(xlsxBuf, "roundtrip_ga4.xlsx").records;
    expect(xlsxAgain.map(r => [r.ga4ConversionsSource, r.ga4RevenueSource])).toEqual([
      ["measured", "measured"],
      ["measured", "fallback"],
      ["fallback", "fallback"],
    ]);
  });

  it("never uses fallback GA4 values for GA4_DISCREPANCY anomaly detection or HTML report verification", () => {
    const records = Array.from({ length: 10 }, (_, idx) => {
      const day = String(idx + 1).padStart(2, "0");
      return {
        ...parseAdDataRows([row("Google Ads", { date: `2026-11-${day}`, conversions: 20, revenue: 2000000 })], "fb.csv").records[0],
        // 혹시 외부에서 fallback 행에 인위적인 숫자 차이가 들어가 있더라도 fallback이므로 정합성 판단 제외
        ga4Conversions: 5,
        ga4ConversionsSource: "fallback" as const,
        ga4RevenueSource: "fallback" as const,
        ga4Source: "fallback" as const,
      };
    });
    const anomalies = detectAnomalies(records, undefined, { evaluationWindowDays: 7 });
    expect(anomalies.some((a) => a.type === "GA4_DISCREPANCY")).toBe(false);

    const report = generateReport({
      type: "weekly",
      records,
      anomalies,
      auditSummary: auditCampaignSettings([]),
      dataSourceMode: "uploaded",
    });
    expect(report.kpiSnapshot.ga4DiscrepancyPct).toBeNull();
    const html = renderReportToHtml(report);
    expect(html).toContain("매체 대체값 · 괴리 N/A");
    expect(html).toContain("GA4 실측 전환·매출 컬럼을 연동");
  });

  it("rejects period comparison with N/A and explicit reason when dates are missing even if observed day counts match", () => {
    // 현재 기간(11/08~11/14, 7일) 중 5일만 존재 + 이전 기간(11/01~11/07, 7일) 중 5일만 존재 (관측 일수는 5 === 5 동일하지만 각 2일 누락)
    const sparseDates = [
      "2026-11-01", "2026-11-02", "2026-11-04", "2026-11-05", "2026-11-07",
      "2026-11-08", "2026-11-09", "2026-11-11", "2026-11-12", "2026-11-14",
    ];
    const records = parseAdDataRows(
      sparseDates.map((date) => row("Google Ads", { date })),
      "sparse_equal_days.csv"
    ).records;

    const cov = evaluatePeriodComparisonCoverage({
      currentRecords: records.filter((r) => r.date >= "2026-11-08"),
      previousRecords: records.filter((r) => r.date <= "2026-11-07"),
      currentStart: "2026-11-08",
      currentEnd: "2026-11-14",
      previousStart: "2026-11-01",
      previousEnd: "2026-11-07",
    });
    expect(cov.currentObservedDays).toBe(5);
    expect(cov.previousObservedDays).toBe(5);
    expect(cov.comparable).toBe(false);
    expect(cov.missingCurrentDates).toEqual(["2026-11-10", "2026-11-13"]);
    expect(cov.missingPreviousDates).toEqual(["2026-11-03", "2026-11-06"]);
    expect(cov.reason).toContain("누락");

    const report = generateReport({
      type: "weekly",
      records,
      anomalies: [],
      auditSummary: auditCampaignSettings([]),
      dataSourceMode: "uploaded",
    });
    expect(report.periodComparison.comparable).toBe(false);
    expect(report.periodComparison.spendChangePct).toBeNull();
    expect(report.periodComparison.incomparableReason).toContain("누락");
    expect(renderReportToHtml(report)).toContain("비교 불가 (N/A)");

    const agentOut = runAgentWithTools("최근 7일 광고 성과 비교해줘", ctx(records));
    expect(agentOut.answer).toContain("누락");
  });

  it("loads TS production engine validation metrics dynamically from ts-production-validation.json", () => {
    const summary = getResearchSummary();
    expect(summary.tsProductionValidation).toBe(TS_VALIDATION_JSON);
    expect(summary.tsProductionValidation.sourceDataset).toBe("research/holdout_parity_dataset.json");
    expect(summary.tsProductionValidation.evaluatedCampaignDays).toBe(1215);
  });
});
