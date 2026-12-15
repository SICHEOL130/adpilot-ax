import {
  AdChannel,
  CalculatedMetrics,
  CampaignSummary,
  ChannelSummary,
  CreativeSummary,
  DailyAdRecord,
  DailySeriesPoint,
} from "./types";

/**
 * 0으로 나누기 및 NaN/Infinity 방지를 포함한 안전한 나눗셈
 */
export function safeDivide(
  numerator: number,
  denominator: number
): number | null {
  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    denominator === 0
  ) {
    return null;
  }
  const result = numerator / denominator;
  return Number.isFinite(result) ? result : null;
}

export function roundTo(value: number | null, digits = 2): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const factor = Math.pow(10, digits);
  return Math.round(value * factor) / factor;
}

export function resolveGa4RecordSources(r: DailyAdRecord): {
  conversionsSource: "measured" | "fallback";
  revenueSource: "measured" | "fallback";
} {
  const conversionsSource: "measured" | "fallback" =
    r.ga4ConversionsSource ?? (r.ga4Source === "fallback" ? "fallback" : "measured");
  const revenueSource: "measured" | "fallback" =
    r.ga4RevenueSource ?? (r.ga4Source === "fallback" ? "fallback" : "measured");
  return { conversionsSource, revenueSource };
}

function summarizeSourceStatus(
  measuredCount: number,
  fallbackCount: number
): "measured" | "mixed" | "fallback" {
  if (fallbackCount === 0) return "measured";
  if (measuredCount === 0) return "fallback";
  return "mixed";
}

/**
 * 레코드 집합으로부터 표준 광고 지표를 정확하게 계산합니다.
 * - CTR (%) = (clicks / impressions) * 100
 * - CPC (KRW) = spend / clicks
 * - CPM (KRW) = (spend / impressions) * 1000
 * - CPA (KRW) = spend / conversions
 * - CVR (%) = (conversions / clicks) * 100
 * - ROAS (%) = (revenue / spend) * 100
 * - GA4 Discrepancy (%): 실제 측정된 GA4 전환(measured) 행만 집계하여 산출. 대체값(fallback)만 있으면 null 반환.
 */
export function calculateMetrics(records: DailyAdRecord[]): CalculatedMetrics {
  let spend = 0;
  let revenue = 0;
  let impressions = 0;
  let clicks = 0;
  let conversions = 0;
  let ga4Conversions = 0;
  let ga4Revenue = 0;
  let budgetTotal = 0;
  let weightedTargetRoas = 0;
  let weightedTargetCpa = 0;
  let weightSum = 0;

  let ga4ConvMeasuredCount = 0;
  let ga4ConvFallbackCount = 0;
  let ga4RevMeasuredCount = 0;
  let ga4RevFallbackCount = 0;
  let measuredConvSum = 0;
  let measuredGa4ConvSum = 0;

  for (const r of records) {
    const { conversionsSource, revenueSource } = resolveGa4RecordSources(r);
    if (conversionsSource === "fallback") ga4ConvFallbackCount++;
    else ga4ConvMeasuredCount++;
    if (revenueSource === "fallback") ga4RevFallbackCount++;
    else ga4RevMeasuredCount++;

    const s = Number.isFinite(r.spend) && r.spend >= 0 ? r.spend : 0;
    const rev = Number.isFinite(r.revenue) && r.revenue >= 0 ? r.revenue : 0;
    const imp =
      Number.isFinite(r.impressions) && r.impressions >= 0 ? r.impressions : 0;
    const clk = Number.isFinite(r.clicks) && r.clicks >= 0 ? r.clicks : 0;
    const conv =
      Number.isFinite(r.conversions) && r.conversions >= 0 ? r.conversions : 0;
    const gConv =
      Number.isFinite(r.ga4Conversions) && r.ga4Conversions >= 0
        ? r.ga4Conversions
        : 0;
    const gRev =
      Number.isFinite(r.ga4Revenue) && r.ga4Revenue >= 0 ? r.ga4Revenue : 0;
    const bud =
      Number.isFinite(r.dailyBudget) && r.dailyBudget >= 0 ? r.dailyBudget : 0;

    spend += s;
    revenue += rev;
    impressions += imp;
    clicks += clk;
    conversions += conv;
    ga4Conversions += gConv;
    ga4Revenue += gRev;
    budgetTotal += bud;

    if (conversionsSource === "measured") {
      measuredConvSum += conv;
      measuredGa4ConvSum += gConv;
    }

    const w = s > 0 ? s : 1;
    weightedTargetRoas += (r.targetRoas || 350) * w;
    weightedTargetCpa += (r.targetCpa || 22000) * w;
    weightSum += w;
  }

  const ctrRaw = safeDivide(clicks * 100, impressions);
  const cpcRaw = safeDivide(spend, clicks);
  const cpmRaw = safeDivide(spend * 1000, impressions);
  const cpaRaw = safeDivide(spend, conversions);
  const cvrRaw = safeDivide(conversions * 100, clicks);
  const roasRaw = safeDivide(revenue * 100, spend);
  const ga4DiscrepancyRaw =
    ga4ConvMeasuredCount === 0
      ? null
      : measuredGa4ConvSum === 0 && measuredConvSum === 0
        ? 0
        : safeDivide(
            (measuredConvSum - measuredGa4ConvSum) * 100,
            measuredGa4ConvSum
          );
  const budgetUtilizationRaw = safeDivide(spend * 100, budgetTotal);

  const ga4ConversionsStatus = summarizeSourceStatus(
    ga4ConvMeasuredCount,
    ga4ConvFallbackCount
  );
  const ga4RevenueStatus = summarizeSourceStatus(
    ga4RevMeasuredCount,
    ga4RevFallbackCount
  );
  const ga4MeasurementStatus: CalculatedMetrics["ga4MeasurementStatus"] =
    ga4ConversionsStatus === "measured" && ga4RevenueStatus === "measured"
      ? "measured"
      : ga4ConversionsStatus === "fallback" && ga4RevenueStatus === "fallback"
        ? "fallback"
        : "mixed";

  return {
    spend: Math.round(spend),
    revenue: Math.round(revenue),
    impressions: Math.round(impressions),
    clicks: Math.round(clicks),
    conversions: Math.round(conversions),
    ga4Conversions: Math.round(ga4Conversions),
    ga4Revenue: Math.round(ga4Revenue),
    ctr: roundTo(ctrRaw, 2),
    cpc: roundTo(cpcRaw, 0),
    cpm: roundTo(cpmRaw, 0),
    cpa: roundTo(cpaRaw, 0),
    cvr: roundTo(cvrRaw, 2),
    roas: roundTo(roasRaw, 1),
    ga4DiscrepancyPct: roundTo(ga4DiscrepancyRaw, 1),
    ga4ConversionsStatus,
    ga4RevenueStatus,
    ga4MeasurementStatus,
    ga4ConversionsMeasuredRows: ga4ConvMeasuredCount,
    ga4RevenueMeasuredRows: ga4RevMeasuredCount,
    totalRows: records.length,
    targetRoas: weightSum > 0 ? Math.round(weightedTargetRoas / weightSum) : 350,
    targetCpa: weightSum > 0 ? Math.round(weightedTargetCpa / weightSum) : 22000,
    budgetTotal: Math.round(budgetTotal),
    budgetUtilizationPct: roundTo(budgetUtilizationRaw, 1),
  };
}

export function filterRecords(
  records: DailyAdRecord[],
  options: {
    startDate?: string;
    endDate?: string;
    channels?: AdChannel[];
    campaignId?: string;
  }
): DailyAdRecord[] {
  return records.filter((r) => {
    if (options.startDate && r.date < options.startDate) return false;
    if (options.endDate && r.date > options.endDate) return false;
    if (
      options.channels &&
      options.channels.length > 0 &&
      !options.channels.includes(r.channel)
    ) {
      return false;
    }
    if (
      options.campaignId &&
      options.campaignId !== "ALL" &&
      r.campaignId !== options.campaignId
    ) {
      return false;
    }
    return true;
  });
}

export function aggregateByDate(records: DailyAdRecord[]): DailySeriesPoint[] {
  const byDate = new Map<string, DailyAdRecord[]>();
  for (const r of records) {
    const arr = byDate.get(r.date) ?? [];
    arr.push(r);
    byDate.set(r.date, arr);
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => ({
      date,
      ...calculateMetrics(list),
    }));
}

export function aggregateByChannel(records: DailyAdRecord[]): ChannelSummary[] {
  const totalSpend = records.reduce(
    (acc, r) => acc + (Number.isFinite(r.spend) && r.spend > 0 ? r.spend : 0),
    0
  );
  const byChannel = new Map<AdChannel, DailyAdRecord[]>();

  for (const r of records) {
    const arr = byChannel.get(r.channel) ?? [];
    arr.push(r);
    byChannel.set(r.channel, arr);
  }

  return Array.from(byChannel.entries())
    .map(([channel, list]) => {
      const m = calculateMetrics(list);
      const uniqueCampaigns = new Set(list.map((r) => r.campaignId));
      return {
        channel,
        campaignCount: uniqueCampaigns.size,
        spendSharePct:
          roundTo(safeDivide(m.spend * 100, totalSpend), 1) ?? 0,
        ...m,
      };
    })
    .sort((a, b) => b.spend - a.spend);
}

export function aggregateByCampaign(
  records: DailyAdRecord[]
): CampaignSummary[] {
  const byCampaign = new Map<string, DailyAdRecord[]>();
  for (const r of records) {
    const arr = byCampaign.get(r.campaignId) ?? [];
    arr.push(r);
    byCampaign.set(r.campaignId, arr);
  }

  return Array.from(byCampaign.entries())
    .map(([campaignId, list]) => {
      const m = calculateMetrics(list);
      const dates = new Set(list.map((r) => r.date));
      return {
        campaignId,
        campaignName: list[0].campaignName,
        channel: list[0].channel,
        daysActive: dates.size,
        ...m,
      };
    })
    .sort((a, b) => (b.roas ?? -1) - (a.roas ?? -1));
}

export function aggregateByCreative(
  records: DailyAdRecord[]
): CreativeSummary[] {
  const byCreative = new Map<string, DailyAdRecord[]>();
  for (const r of records) {
    const arr = byCreative.get(r.creativeId) ?? [];
    arr.push(r);
    byCreative.set(r.creativeId, arr);
  }

  return Array.from(byCreative.entries())
    .map(([creativeId, list]) => {
      const m = calculateMetrics(list);
      return {
        creativeId,
        creativeName: list[0].creativeName,
        creativeFormat: list[0].creativeFormat,
        channel: list[0].channel,
        campaignName: list[0].campaignName,
        ...m,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);
}

export function computePercentChange(
  current: number | null,
  previous: number | null
): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return roundTo(((current - previous) / Math.abs(previous)) * 100, 1);
}

export function getDateBounds(records: DailyAdRecord[]): {
  minDate: string;
  maxDate: string;
} {
  if (records.length === 0) {
    return { minDate: "2026-09-16", maxDate: "2026-12-14" };
  }
  let minDate = records[0].date;
  let maxDate = records[0].date;
  for (const r of records) {
    if (r.date < minDate) minDate = r.date;
    if (r.date > maxDate) maxDate = r.date;
  }
  return { minDate, maxDate };
}

export function isValidCalendarDate(
  year: number,
  month: number,
  day: number
): boolean {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day)
  ) {
    return false;
  }
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function isValidDateString(dateStr: string): boolean {
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  return isValidCalendarDate(
    Number(match[1]),
    Number(match[2]),
    Number(match[3])
  );
}

export function shiftDate(dateStr: string, daysDelta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + daysDelta));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function enumerateDateRange(startDate: string, endDate: string): string[] {
  if (!isValidDateString(startDate) || !isValidDateString(endDate) || startDate > endDate) {
    return [];
  }
  const dates: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate && dates.length < 4000) {
    dates.push(cursor);
    cursor = shiftDate(cursor, 1);
  }
  return dates;
}

export interface PeriodComparisonCoverage {
  comparable: boolean;
  status: "full" | "partial_missing" | "no_data";
  expectedDays: number;
  currentObservedDays: number;
  previousObservedDays: number;
  missingCurrentDates: string[];
  missingPreviousDates: string[];
  reason: string | null;
}

function formatMissingSample(dates: string[]): string {
  if (dates.length === 0) return "";
  const shown = dates.slice(0, 3).join(", ");
  return dates.length > 3 ? `${shown} 외 ${dates.length - 3}일` : shown;
}

/**
 * 현재 기간과 이전 비교 기간이 요청된 전체 달력 날짜 범위를 빠짐없이 충족하는지 검증합니다.
 * 일부 날짜가 누락되었는데 관측 일수만 같다는 이유만으로 증감률을 계산하지 않습니다.
 */
export function evaluatePeriodComparisonCoverage(params: {
  currentRecords: DailyAdRecord[];
  previousRecords: DailyAdRecord[];
  currentStart: string;
  currentEnd: string;
  previousStart: string;
  previousEnd: string;
}): PeriodComparisonCoverage {
  const {
    currentRecords,
    previousRecords,
    currentStart,
    currentEnd,
    previousStart,
    previousEnd,
  } = params;

  const expectedCurDates = enumerateDateRange(currentStart, currentEnd);
  const expectedPrevDates = enumerateDateRange(previousStart, previousEnd);
  const expectedDays = expectedCurDates.length;

  const curSet = new Set(currentRecords.map((r) => r.date));
  const prevSet = new Set(previousRecords.map((r) => r.date));

  const missingCurrentDates = expectedCurDates.filter((d) => !curSet.has(d));
  const missingPreviousDates = expectedPrevDates.filter((d) => !prevSet.has(d));

  const currentObservedDays = expectedCurDates.length - missingCurrentDates.length;
  const previousObservedDays = expectedPrevDates.length - missingPreviousDates.length;

  const comparable =
    expectedDays > 0 &&
    expectedPrevDates.length === expectedDays &&
    missingCurrentDates.length === 0 &&
    missingPreviousDates.length === 0;

  let status: PeriodComparisonCoverage["status"] = "full";
  let reason: string | null = null;

  if (!comparable) {
    if (previousObservedDays === 0) {
      status = "no_data";
      reason =
        missingCurrentDates.length > 0
          ? `현재 기간(${currentStart}~${currentEnd}) ${currentObservedDays}/${expectedDays}일 관측(${missingCurrentDates.length}일 누락: ${formatMissingSample(missingCurrentDates)}) 및 이전 비교 기간(${previousStart}~${previousEnd}) 데이터 부재로 전기 대비 변화율은 산출하지 않았습니다.`
          : `이전 비교 기간(${previousStart}~${previousEnd}, ${expectedDays}일) 데이터가 없어 전기 대비 변화율은 산출하지 않았습니다.`;
    } else {
      status = "partial_missing";
      const parts: string[] = [];
      if (missingCurrentDates.length > 0) {
        parts.push(
          `현재 기간(${currentStart}~${currentEnd}) 일부 누락(${currentObservedDays}일/${expectedDays}일) [누락: ${formatMissingSample(missingCurrentDates)}]`
        );
      }
      if (missingPreviousDates.length > 0) {
        parts.push(
          `이전 기간(${previousStart}~${previousEnd}) 일부 누락(${previousObservedDays}일/${expectedDays}일) [누락: ${formatMissingSample(missingPreviousDates)}]`
        );
      }
      reason = `${parts.join(" · ")} — 요청 전체 날짜 범위 미충족으로 전기 대비 변화율은 산출하지 않았습니다.`;
    }
  }

  return {
    comparable,
    status,
    expectedDays,
    currentObservedDays,
    previousObservedDays,
    missingCurrentDates,
    missingPreviousDates,
    reason,
  };
}

/**
 * 숫자 포맷터 (한국어 SaaS 대시보드용)
 */
export function formatKRW(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `₩${Math.round(value).toLocaleString("ko-KR")}`;
}

export function formatCompactKRW(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 100000000) {
    return `${sign}₩${(abs / 100000000).toFixed(2)}억`;
  }
  if (abs >= 10000) {
    return `${sign}₩${Math.round(abs / 10000).toLocaleString("ko-KR")}만`;
  }
  return `${sign}₩${Math.round(abs).toLocaleString("ko-KR")}`;
}

export function formatNumber(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return Math.round(value).toLocaleString("ko-KR");
}

export function formatPercent(value: number | null, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value.toFixed(digits)}%`;
}
