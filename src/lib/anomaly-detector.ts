import {
  AnomalyItem,
  AnomalySeverity,
  AnomalyThresholds,
  AnomalyType,
  DailyAdRecord,
  DetectionBenchmarkResult,
  GroundTruthAnomaly,
} from "./types";
import { calculateMetrics, resolveGa4RecordSources, roundTo, safeDivide } from "./metrics";

export type OperationalDetectorModel = "ewma-hybrid-v2" | "legacy-hybrid-v1";

export const DEFAULT_ANOMALY_THRESHOLDS: AnomalyThresholds = {
  zScoreThreshold: 2.0,
  spendSpikePct: 45,
  ctrDropPct: -30,
  cpcSpikePct: 35,
  cpaRisePct: 40,
  cvrDropPct: -35,
  roasBelowTargetRatio: 0.6,
  budgetOverrunPct: 128,
  ga4DiscrepancyPct: 24,
  lookbackDays: 14,
};

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function stdDev(values: number[], avg: number): number {
  if (values.length < 2) return 0;
  const variance =
    values.reduce((acc, v) => acc + Math.pow(v - avg, 2), 0) /
    (values.length - 1);
  return Math.sqrt(variance);
}

interface CampaignDayMetric {
  date: string;
  campaignId: string;
  campaignName: string;
  channel: DailyAdRecord["channel"];
  spend: number;
  dailyBudget: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenue: number;
  ga4Conversions: number;
  hasMeasuredGa4Conversions: boolean;
  measuredConversions: number;
  measuredGa4Conversions: number;
  ctr: number;
  cpc: number;
  cpa: number | null;
  cvr: number;
  roas: number;
  targetRoas: number;
  targetCpa: number;
}

function buildCampaignDailySeries(
  records: DailyAdRecord[]
): Map<string, CampaignDayMetric[]> {
  const grouped = new Map<string, Map<string, DailyAdRecord[]>>();
  for (const r of records) {
    if (!grouped.has(r.campaignId)) {
      grouped.set(r.campaignId, new Map());
    }
    const byDate = grouped.get(r.campaignId)!;
    const arr = byDate.get(r.date) ?? [];
    arr.push(r);
    byDate.set(r.date, arr);
  }

  const result = new Map<string, CampaignDayMetric[]>();
  for (const [campaignId, byDate] of grouped.entries()) {
    const series: CampaignDayMetric[] = Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, list]) => {
        const m = calculateMetrics(list);
        let measuredConversions = 0;
        let measuredGa4Conversions = 0;
        let hasMeasuredGa4Conversions = false;
        for (const r of list) {
          const { conversionsSource } = resolveGa4RecordSources(r);
          if (conversionsSource === "measured") {
            hasMeasuredGa4Conversions = true;
            measuredConversions +=
              Number.isFinite(r.conversions) && r.conversions >= 0 ? r.conversions : 0;
            measuredGa4Conversions +=
              Number.isFinite(r.ga4Conversions) && r.ga4Conversions >= 0
                ? r.ga4Conversions
                : 0;
          }
        }
        return {
          date,
          campaignId,
          campaignName: list[0].campaignName,
          channel: list[0].channel,
          spend: m.spend,
          dailyBudget: m.budgetTotal,
          impressions: m.impressions,
          clicks: m.clicks,
          conversions: m.conversions,
          revenue: m.revenue,
          ga4Conversions: m.ga4Conversions,
          hasMeasuredGa4Conversions,
          measuredConversions,
          measuredGa4Conversions,
          ctr: m.ctr ?? 0,
          cpc: m.cpc ?? 0,
          cpa: m.cpa,
          cvr: m.cvr ?? 0,
          roas: m.roas ?? 0,
          targetRoas: m.targetRoas,
          targetCpa: m.targetCpa,
        };
      });
    result.set(campaignId, series);
  }
  return result;
}

function computeZScore(current: number, baseline: number[]): number | null {
  if (baseline.length < 4) return null;
  const avg = mean(baseline);
  const sd = stdDev(baseline, avg);
  if (sd < 1e-6) return null;
  return roundTo((current - avg) / sd, 2);
}

/**
 * 강건 EWMA 제어 차트 기준선 계산 (이상치 오염 방지: 이탈 시 기준선 업데이트 보류)
 * Python 연구 모듈(research/anomaly_benchmark.py)과 동일한 초기화/분산(ddof=0) 규약을 따릅니다.
 */
function computeRobustEwmaTrack(
  values: (number | null)[],
  direction: "high" | "low",
  alpha: number,
  lMult: number,
  options?: { minStartIdx?: number; minRel?: number }
): Array<{ ewma: number; sd: number; zEwma: number | null; flagged: boolean }> {
  const validInit = values
    .slice(0, 14)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const initMean = validInit.length > 0 ? mean(validInit) : 0;
  // Python np.var(vals[:14]) (모분산 ddof=0)과 일치
  let ewmVar =
    validInit.length >= 2
      ? validInit.reduce((acc, v) => acc + Math.pow(v - initMean, 2), 0) /
        validInit.length
      : 1.0;
  let ewma =
    values[0] !== null && Number.isFinite(values[0]) ? values[0] : initMean;
  const minStartIdx = options?.minStartIdx ?? 5;
  const minRel = options?.minRel ?? 0;

  return values.map((val, idx) => {
    if (val === null || !Number.isFinite(val)) {
      return {
        ewma,
        sd: Math.sqrt(Math.max(ewmVar, 1e-12)),
        zEwma: null,
        flagged: false,
      };
    }
    if (idx === 0) {
      return {
        ewma,
        sd: Math.sqrt(Math.max(ewmVar, 1e-12)),
        zEwma: 0,
        flagged: false,
      };
    }
    const sd = Math.max(Math.sqrt(Math.max(ewmVar, 0)), 1e-6);
    const zEwma = roundTo((val - ewma) / sd, 2);
    const rel = Math.abs(val - ewma) / Math.max(Math.abs(ewma), 1e-6);
    const isOut =
      idx >= minStartIdx &&
      rel >= minRel &&
      (direction === "high" ? val - ewma > lMult * sd : ewma - val > lMult * sd);

    const snapshot = { ewma, sd, zEwma, flagged: isOut };
    if (!isOut) {
      const diff = val - ewma;
      ewma = alpha * val + (1 - alpha) * ewma;
      ewmVar = (1 - alpha) * (ewmVar + alpha * diff * diff);
    }
    return snapshot;
  });
}

/**
 * Python 연구 모듈(predict_ewma_hybrid_v2)과 100% 동일한 수학적 규약으로
 * 캠페인-일자별 이진 이상 플래그를 산출하는 코어 함수 (연구-운영 Parity 검증용)
 */
export function runEwmaHybridV2ParityCore(
  records: DailyAdRecord[],
  params: { alpha: number; lMult: number; ga4Thresh: number } = {
    alpha: 0.15,
    lMult: 3.8,
    ga4Thresh: 22.0,
  }
): Map<string, number> {
  const seriesMap = buildCampaignDailySeries(records);
  const out = new Map<string, number>();

  for (const series of seriesMap.values()) {
    const validCpas = series
      .map((s) => s.cpa)
      .filter((v): v is number => v !== null && Number.isFinite(v))
      .sort((a, b) => a - b);
    const medCpa =
      validCpas.length > 0
        ? validCpas.length % 2 === 1
          ? validCpas[(validCpas.length - 1) / 2]
          : (validCpas[validCpas.length / 2 - 1] +
              validCpas[validCpas.length / 2]) /
            2
        : 20000;
    const cpaFilled = series.map((s) => (s.cpa !== null ? s.cpa : medCpa * 3.0));

    const spTr = computeRobustEwmaTrack(
      series.map((s) => s.spend),
      "high",
      params.alpha,
      params.lMult,
      { minStartIdx: 14, minRel: 0.25 }
    );
    const ctrTr = computeRobustEwmaTrack(
      series.map((s) => s.ctr),
      "low",
      params.alpha,
      params.lMult,
      { minStartIdx: 14, minRel: 0.2 }
    );
    const cpaTr = computeRobustEwmaTrack(
      cpaFilled,
      "high",
      params.alpha,
      params.lMult,
      { minStartIdx: 14, minRel: 0.24 }
    );
    const cvrTr = computeRobustEwmaTrack(
      series.map((s) => s.cvr),
      "low",
      params.alpha,
      params.lMult,
      { minStartIdx: 14, minRel: 0.25 }
    );

    for (let i = 0; i < series.length; i++) {
      const cur = series[i];
      const baseStart = Math.max(0, i - 14);
      const prevSlice = series.slice(baseStart, i);

      let clicksRel = 0;
      let cvrRel = 0;
      if (prevSlice.length >= 7) {
        const mClk = mean(prevSlice.map((p) => p.clicks));
        const mCvr = mean(prevSlice.map((p) => p.cvr));
        if (mClk > 0) clicksRel = (cur.clicks - mClk) / mClk;
        if (mCvr > 0) cvrRel = (cur.cvr - mCvr) / mCvr;
      }

      const ewmaFlag =
        spTr[i].flagged ||
        ctrTr[i].flagged ||
        cpaTr[i].flagged ||
        cvrTr[i].flagged;
      const convZero =
        cur.conversions === 0 &&
        cur.clicks >= 30 &&
        cur.hasMeasuredGa4Conversions &&
        cur.measuredGa4Conversions >= 3;
      const ga4GapPct =
        cur.hasMeasuredGa4Conversions &&
        (cur.measuredConversions > 0 || cur.measuredGa4Conversions > 0)
          ? ((cur.measuredConversions - cur.measuredGa4Conversions) /
              Math.max(cur.measuredGa4Conversions, 1)) *
            100
          : 0;
      const ga4Gap =
        cur.hasMeasuredGa4Conversions && Math.abs(ga4GapPct) >= params.ga4Thresh;
      const abnormalClick = clicksRel >= 0.5 && cvrRel <= -0.32;
      const budgetOver =
        cur.dailyBudget > 0 && cur.spend / cur.dailyBudget >= 1.28;

      const flagged =
        ewmaFlag || convZero || ga4Gap || abnormalClick || budgetOver ? 1 : 0;
      out.set(`${cur.campaignId}_${cur.date}`, flagged);
    }
  }
  return out;
}

/**
 * 실시간 운영 이상 탐지 엔진 (v2.1)
 * - 기본 모델("ewma-hybrid-v2"): Research Lab 독립 Holdout 검증에서 선정된 강건 EWMA + 도메인 규칙 결합 모델
 * - 비교 모델("legacy-hybrid-v1"): 기존 Rolling 14일 Z-Score + 도메인 규칙 모델
 * 사용자 업로드 CSV 데이터에도 선택된 모델이 동일하게 적용됩니다.
 */
export function detectAnomalies(
  records: DailyAdRecord[],
  thresholds: AnomalyThresholds = DEFAULT_ANOMALY_THRESHOLDS,
  options?: {
    evaluationWindowDays?: number;
    model?: OperationalDetectorModel;
  }
): AnomalyItem[] {
  const seriesMap = buildCampaignDailySeries(records);
  const anomalies: AnomalyItem[] = [];
  const evalWindow = options?.evaluationWindowDays ?? 7;
  const model: OperationalDetectorModel = options?.model ?? "ewma-hybrid-v2";

  // Research Validation 선정 고정 계수 연동: 기본 zScoreThreshold(2.0) -> ewmaL=3.8 (Python EWMA-Hybrid v2와 동일)
  const ewmaAlpha = 0.15;
  const ewmaL = Math.max(2.2, thresholds.zScoreThreshold * 1.9);

  for (const series of seriesMap.values()) {
    if (series.length < 5) continue;
    const startIdx = Math.max(4, series.length - evalWindow);
    const minEwmaIdx = series.length >= 20 ? 14 : 5;

    const spendEwma =
      model === "ewma-hybrid-v2"
        ? computeRobustEwmaTrack(
            series.map((s) => s.spend),
            "high",
            ewmaAlpha,
            ewmaL,
            { minStartIdx: minEwmaIdx, minRel: 0.25 }
          )
        : null;
    const ctrEwma =
      model === "ewma-hybrid-v2"
        ? computeRobustEwmaTrack(
            series.map((s) => s.ctr),
            "low",
            ewmaAlpha,
            ewmaL,
            { minStartIdx: minEwmaIdx, minRel: 0.2 }
          )
        : null;
    const cpcEwma =
      model === "ewma-hybrid-v2"
        ? computeRobustEwmaTrack(
            series.map((s) => s.cpc),
            "high",
            ewmaAlpha,
            ewmaL,
            { minStartIdx: minEwmaIdx, minRel: 0.35 }
          )
        : null;
    const cpaEwma =
      model === "ewma-hybrid-v2"
        ? computeRobustEwmaTrack(
            series.map((s) => s.cpa),
            "high",
            ewmaAlpha,
            ewmaL,
            { minStartIdx: minEwmaIdx, minRel: 0.24 }
          )
        : null;
    const cvrEwma =
      model === "ewma-hybrid-v2"
        ? computeRobustEwmaTrack(
            series.map((s) => (s.conversions > 0 ? s.cvr : null)),
            "low",
            ewmaAlpha,
            ewmaL,
            { minStartIdx: minEwmaIdx, minRel: 0.25 }
          )
        : null;

    for (let i = startIdx; i < series.length; i++) {
      const cur = series[i];
      const baseStart = Math.max(0, i - thresholds.lookbackDays);
      const baseline = series.slice(baseStart, i);
      if (baseline.length < 4) continue;

      const pushAnomaly = (
        type: AnomalyType,
        severity: AnomalySeverity,
        metricName: string,
        previousValue: number,
        currentValue: number,
        changePct: number | null,
        zScore: number | null,
        evidence: string,
        recommendation: string
      ) => {
        anomalies.push({
          id: `${cur.date}_${cur.campaignId}_${type}`,
          detectedAt: cur.date,
          channel: cur.channel,
          campaignId: cur.campaignId,
          campaignName: cur.campaignName,
          type,
          severity,
          metricName,
          previousValue: roundTo(previousValue, 2) ?? previousValue,
          currentValue: roundTo(currentValue, 2) ?? currentValue,
          changePct: roundTo(changePct, 1),
          zScore,
          evidence,
          recommendation,
          status: "open",
        });
      };

      // 1. 광고비 급증 (SPEND_SPIKE)
      const baseSpends = baseline.map((b) => b.spend);
      const refSpend =
        model === "ewma-hybrid-v2" && spendEwma
          ? spendEwma[i].ewma
          : mean(baseSpends);
      const spendChangePct =
        safeDivide((cur.spend - refSpend) * 100, refSpend) ?? 0;
      const spendStat =
        model === "ewma-hybrid-v2" && spendEwma
          ? spendEwma[i].zEwma
          : computeZScore(cur.spend, baseSpends);
      const spendTrigger =
        model === "ewma-hybrid-v2" && spendEwma
          ? spendEwma[i].flagged &&
            spendChangePct >= Math.max(25, thresholds.spendSpikePct * 0.65)
          : spendChangePct >= thresholds.spendSpikePct &&
            (spendStat === null || spendStat >= thresholds.zScoreThreshold);

      if (spendTrigger) {
        pushAnomaly(
          "SPEND_SPIKE",
          spendChangePct >= 75 ? "critical" : "high",
          "일일 광고비",
          refSpend,
          cur.spend,
          spendChangePct,
          spendStat,
          `[${model === "ewma-hybrid-v2" ? "강건 EWMA" : "Rolling Z"}] 기준선(₩${Math.round(refSpend).toLocaleString()}) 대비 +${spendChangePct.toFixed(1)}% 급증 (Score=${spendStat ?? "N/A"})`,
          "입찰 상한(Bid Cap) 및 자동 예산 증액 규칙 점검 후 일일 예산 상한을 즉시 검토하세요."
        );
      }

      // 2. 예산 초과 소진 (BUDGET_OVERRUN)
      const budgetUtil = safeDivide(cur.spend * 100, cur.dailyBudget) ?? 0;
      if (cur.dailyBudget > 0 && budgetUtil >= thresholds.budgetOverrunPct) {
        pushAnomaly(
          "BUDGET_OVERRUN",
          budgetUtil >= 135 ? "critical" : "high",
          "일예산 소진율",
          100,
          budgetUtil,
          budgetUtil - 100,
          null,
          `설정 일예산(₩${cur.dailyBudget.toLocaleString()}) 대비 ${budgetUtil.toFixed(1)}% 초과 소진`,
          "매체 일예산 유연 소진 옵션 및 시간대별 게재 스케줄을 확인하고 소진 속도를 제어하세요."
        );
      }

      // 3. 전환 데이터 누락 (CONVERSION_DROP_ZERO)
      const avgConv = mean(baseline.map((b) => b.conversions));
      if (cur.conversions === 0 && cur.clicks >= 40 && avgConv >= 5) {
        pushAnomaly(
          "CONVERSION_DROP_ZERO",
          "critical",
          "전환 수",
          avgConv,
          0,
          -100,
          computeZScore(
            0,
            baseline.map((b) => b.conversions)
          ),
          `클릭 ${cur.clicks.toLocaleString()}건 발생 및 직전 평균 전환 ${avgConv.toFixed(1)}건 대비 당일 매체 전환 0건 (${cur.hasMeasuredGa4Conversions ? `GA4 실측 전환: ${Math.round(cur.measuredGa4Conversions)}건` : "GA4 전환 미측정·대체값"})`,
          "전환 픽셀/태그(GTM, CAPI, 네이버 전환스크립트) 발화 여부 및 결제 완료 페이지 스크립트를 즉시 점검하세요."
        );
      }

      // 4. 매체 vs GA4 데이터 불일치 (GA4_DISCREPANCY) — 실측 GA4 전환 행만 대상 (대체값으로 정합성 판단 금지)
      if (
        cur.hasMeasuredGa4Conversions &&
        (cur.measuredConversions >= 5 || cur.measuredGa4Conversions >= 5)
      ) {
        const denom = Math.max(cur.measuredGa4Conversions, 1);
        const gapPct =
          ((cur.measuredConversions - cur.measuredGa4Conversions) / denom) * 100;
        if (Math.abs(gapPct) >= thresholds.ga4DiscrepancyPct) {
          pushAnomaly(
            "GA4_DISCREPANCY",
            Math.abs(gapPct) >= 50 ? "critical" : "medium",
            "매체-GA4 전환 괴리율",
            cur.measuredGa4Conversions,
            cur.measuredConversions,
            gapPct,
            null,
            `매체 전환(${Math.round(cur.measuredConversions)}건)과 GA4 실측 전환(${Math.round(cur.measuredGa4Conversions)}건) 간 ${gapPct > 0 ? "+" : ""}${gapPct.toFixed(1)}% 불일치`,
            cur.measuredConversions === 0
              ? "매체 전환 태그 누락 가능성이 높습니다. 매체별 전환 API 전송 로그를 확인하세요."
              : "뷰스루(View-through) 기여 기간 및 중복 전환 이벤트(중복 발화) 여부를 GA4와 대조하세요."
          );
        }
      }

      // 5. CTR 급락 (CTR_DROP)
      const baseCtrs = baseline.map((b) => b.ctr);
      const refCtr =
        model === "ewma-hybrid-v2" && ctrEwma
          ? ctrEwma[i].ewma
          : mean(baseCtrs);
      const ctrChangePct = safeDivide((cur.ctr - refCtr) * 100, refCtr) ?? 0;
      const ctrStat =
        model === "ewma-hybrid-v2" && ctrEwma
          ? ctrEwma[i].zEwma
          : computeZScore(cur.ctr, baseCtrs);
      const ctrTrigger =
        model === "ewma-hybrid-v2" && ctrEwma
          ? ctrEwma[i].flagged &&
            ctrChangePct <= Math.min(-20, thresholds.ctrDropPct * 0.7)
          : ctrChangePct <= thresholds.ctrDropPct &&
            (ctrStat === null || ctrStat <= -thresholds.zScoreThreshold);

      if (ctrTrigger) {
        pushAnomaly(
          "CTR_DROP",
          ctrChangePct <= -45 ? "high" : "medium",
          "CTR (%)",
          refCtr,
          cur.ctr,
          ctrChangePct,
          ctrStat,
          `[${model === "ewma-hybrid-v2" ? "강건 EWMA" : "Rolling Z"}] 기준 CTR(${refCtr.toFixed(2)}%) 대비 ${ctrChangePct.toFixed(1)}% 하락 (Score=${ctrStat ?? "N/A"})`,
          "광고 소재 피로도(Frequency 상승) 가능성이 높습니다. Creative Studio에서 신규 변형 소재를 생성해 교체 테스트하세요."
        );
      }

      // 6. CPC 급증 (CPC_SPIKE)
      const baseCpcs = baseline.map((b) => b.cpc);
      const refCpc =
        model === "ewma-hybrid-v2" && cpcEwma
          ? cpcEwma[i].ewma
          : mean(baseCpcs);
      const cpcChangePct = safeDivide((cur.cpc - refCpc) * 100, refCpc) ?? 0;
      const cpcStat =
        model === "ewma-hybrid-v2" && cpcEwma
          ? cpcEwma[i].zEwma
          : computeZScore(cur.cpc, baseCpcs);
      const cpcTrigger =
        model === "ewma-hybrid-v2" && cpcEwma
          ? cpcEwma[i].flagged &&
            cpcChangePct >= Math.max(25, thresholds.cpcSpikePct * 0.75)
          : cpcChangePct >= thresholds.cpcSpikePct &&
            (cpcStat === null || cpcStat >= thresholds.zScoreThreshold);

      if (cpcTrigger) {
        pushAnomaly(
          "CPC_SPIKE",
          cpcChangePct >= 60 ? "high" : "medium",
          "CPC (원)",
          refCpc,
          cur.cpc,
          cpcChangePct,
          cpcStat,
          `[${model === "ewma-hybrid-v2" ? "강건 EWMA" : "Rolling Z"}] 기준 CPC(₩${Math.round(refCpc).toLocaleString()}) 대비 +${cpcChangePct.toFixed(1)}% 상승 (Score=${cpcStat ?? "N/A"})`,
          "경쟁 입찰 상승 또는 품질지수 하락 여부와 비효율 검색어 유입을 점검하세요."
        );
      }

      // 7. 비정상 클릭 급증 + CVR 급락 (ABNORMAL_CLICK_CVR)
      const baseClicks = baseline.map((b) => b.clicks);
      const avgClicks = mean(baseClicks);
      const clickJumpPct =
        safeDivide((cur.clicks - avgClicks) * 100, avgClicks) ?? 0;
      const baseCvrs = baseline
        .filter((b) => b.conversions > 0)
        .map((b) => b.cvr);
      const refCvr =
        model === "ewma-hybrid-v2" && cvrEwma
          ? cvrEwma[i].ewma
          : mean(baseCvrs);
      const cvrChangePct =
        refCvr > 0 ? safeDivide((cur.cvr - refCvr) * 100, refCvr) ?? 0 : 0;

      if (clickJumpPct >= 50 && cvrChangePct <= -32) {
        pushAnomaly(
          "ABNORMAL_CLICK_CVR",
          "critical",
          "클릭/CVR 이상 패턴",
          refCvr,
          cur.cvr,
          cvrChangePct,
          computeZScore(cur.clicks, baseClicks),
          `클릭 수 +${clickJumpPct.toFixed(1)}% 급증(${Math.round(avgClicks)}→${cur.clicks}) 대비 CVR ${cvrChangePct.toFixed(1)}% 급락(${refCvr.toFixed(2)}%→${cur.cvr.toFixed(2)}%)`,
          "무효 클릭(봇/오클릭 지면) 또는 랜딩페이지 이탈 오류 가능성이 높습니다. 게재 위치별 제외 및 랜딩 속도를 점검하세요."
        );
      } else if (cur.conversions > 0 && refCvr > 0) {
        const cvrTrigger =
          model === "ewma-hybrid-v2" && cvrEwma
            ? cvrEwma[i].flagged &&
              cvrChangePct <= Math.min(-25, thresholds.cvrDropPct * 0.75)
            : cvrChangePct <= thresholds.cvrDropPct &&
              (computeZScore(cur.cvr, baseCvrs) ?? -3) <=
                -thresholds.zScoreThreshold;
        if (cvrTrigger) {
          pushAnomaly(
            "CVR_DROP",
            "high",
            "CVR (%)",
            refCvr,
            cur.cvr,
            cvrChangePct,
            model === "ewma-hybrid-v2" && cvrEwma
              ? cvrEwma[i].zEwma
              : computeZScore(cur.cvr, baseCvrs),
            `[${model === "ewma-hybrid-v2" ? "강건 EWMA" : "Rolling Z"}] 기준 CVR(${refCvr.toFixed(2)}%) 대비 ${cvrChangePct.toFixed(1)}% 하락`,
            "랜딩페이지 품절/결제 오류 여부 및 타겟 오디언스 확장을 점검하세요."
          );
        }
      }

      // 9. CPA 급상승 (CPA_RISE)
      const validBaseCpas = baseline
        .map((b) => b.cpa)
        .filter((v): v is number => v !== null && v > 0);
      if (cur.cpa !== null && validBaseCpas.length >= 4) {
        const refCpa =
          model === "ewma-hybrid-v2" && cpaEwma && cpaEwma[i].ewma > 0
            ? cpaEwma[i].ewma
            : mean(validBaseCpas);
        const cpaChangePct =
          safeDivide((cur.cpa - refCpa) * 100, refCpa) ?? 0;
        const cpaStat =
          model === "ewma-hybrid-v2" && cpaEwma
            ? cpaEwma[i].zEwma
            : computeZScore(cur.cpa, validBaseCpas);
        const cpaTrigger =
          model === "ewma-hybrid-v2" && cpaEwma
            ? cpaEwma[i].flagged &&
              cpaChangePct >= Math.max(24, thresholds.cpaRisePct * 0.65)
            : cpaChangePct >= thresholds.cpaRisePct &&
              (cpaStat === null || cpaStat >= thresholds.zScoreThreshold);

        if (cpaTrigger) {
          pushAnomaly(
            "CPA_RISE",
            cpaChangePct >= 75 ? "critical" : "high",
            "CPA (원)",
            refCpa,
            cur.cpa,
            cpaChangePct,
            cpaStat,
            `[${model === "ewma-hybrid-v2" ? "강건 EWMA" : "Rolling Z"}] 기준 CPA(₩${Math.round(refCpa).toLocaleString()}) 대비 +${cpaChangePct.toFixed(1)}% 상승 (목표 CPA: ₩${cur.targetCpa.toLocaleString()})`,
            "저효율 광고그룹·소재의 예산을 20~30% 하향 조정하고 고전환 타겟으로 재배분을 검토하세요."
          );
        }
      }

      // 10. ROAS 목표 미달 (ROAS_BELOW_TARGET)
      const roasFloor = cur.targetRoas * thresholds.roasBelowTargetRatio;
      if (cur.conversions > 0 && cur.roas < roasFloor) {
        const gapFromTarget =
          safeDivide((cur.roas - cur.targetRoas) * 100, cur.targetRoas) ?? 0;
        pushAnomaly(
          "ROAS_BELOW_TARGET",
          cur.roas < cur.targetRoas * 0.55 ? "high" : "medium",
          "ROAS (%)",
          cur.targetRoas,
          cur.roas,
          gapFromTarget,
          null,
          `당일 ROAS ${cur.roas.toFixed(1)}%로 목표 ROAS(${cur.targetRoas}%)의 ${Math.round((cur.roas / cur.targetRoas) * 100)}% 수준`,
          "목표 ROAS 미달 구간이 3일 이상 지속 시 입찰 전략 재설정 및 비효율 소재 일시중지를 권장합니다."
        );
      }
    }
  }

  const severityOrder: Record<AnomalySeverity, number> = {
    critical: 0,
    high: 1,
    medium: 2,
  };
  return anomalies.sort((a, b) => {
    if (b.detectedAt !== a.detectedAt) {
      return b.detectedAt.localeCompare(a.detectedAt);
    }
    return severityOrder[a.severity] - severityOrder[b.severity];
  });
}

export function evaluateAnomalyDetection(
  records: DailyAdRecord[],
  groundTruths: GroundTruthAnomaly[],
  thresholds: AnomalyThresholds = DEFAULT_ANOMALY_THRESHOLDS,
  model: OperationalDetectorModel = "ewma-hybrid-v2"
): DetectionBenchmarkResult {
  const start = performance.now();
  const evalWindow = 7;
  const detected = detectAnomalies(records, thresholds, {
    evaluationWindowDays: evalWindow,
    model,
  });
  const executionMs = roundTo(performance.now() - start, 2) ?? 0;

  const allCampaignDays = new Set<string>();
  const dates = Array.from(new Set(records.map((r) => r.date))).sort();
  const evalDates = new Set(dates.slice(-evalWindow));
  for (const r of records) {
    if (evalDates.has(r.date)) {
      allCampaignDays.add(`${r.campaignId}_${r.date}`);
    }
  }

  const positiveTruthKeys = new Set<string>();
  for (const gt of groundTruths) {
    for (const d of evalDates) {
      if (d >= gt.startDate && d <= gt.endDate) {
        positiveTruthKeys.add(`${gt.campaignId}_${d}`);
      }
    }
  }

  const predictedPositiveKeys = new Set<string>();
  for (const a of detected) {
    if (evalDates.has(a.detectedAt)) {
      predictedPositiveKeys.add(`${a.campaignId}_${a.detectedAt}`);
    }
  }

  let truePositives = 0;
  let falsePositives = 0;
  let falseNegatives = 0;
  let trueNegatives = 0;

  for (const key of allCampaignDays) {
    const isActual = positiveTruthKeys.has(key);
    const isPred = predictedPositiveKeys.has(key);
    if (isActual && isPred) truePositives++;
    else if (!isActual && isPred) falsePositives++;
    else if (isActual && !isPred) falseNegatives++;
    else trueNegatives++;
  }

  const precision =
    roundTo(safeDivide(truePositives * 100, truePositives + falsePositives), 1) ??
    0;
  const recall =
    roundTo(safeDivide(truePositives * 100, truePositives + falseNegatives), 1) ??
    0;
  const f1Score =
    precision + recall > 0
      ? roundTo((2 * precision * recall) / (precision + recall), 1) ?? 0
      : 0;
  const falsePositiveRate =
    roundTo(
      safeDivide(falsePositives * 100, falsePositives + trueNegatives),
      1
    ) ?? 0;

  return {
    truePositives,
    falsePositives,
    falseNegatives,
    precision,
    recall,
    f1Score,
    falsePositiveRate,
    evaluatedCampaignDays: allCampaignDays.size,
    executionMs,
  };
}
