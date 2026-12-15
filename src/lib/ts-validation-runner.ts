import {
  DEFAULT_ANOMALY_THRESHOLDS,
  detectAnomalies,
  runEwmaHybridV2ParityCore,
} from "./anomaly-detector";
import { DailyAdRecord } from "./types";

export interface ParityRow {
  date: string;
  dayIdx: number;
  split: string;
  channel: DailyAdRecord["channel"];
  campaignId: string;
  campaignName: string;
  dailyBudget: number;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenue: number;
  ga4Conversions: number;
  ga4Revenue: number;
  targetRoas: number;
  targetCpa: number;
  isAnomaly: number;
  pyPred: number;
}

export interface ParityDatasetFile {
  fixedParams: { alpha: number; L: number; ga4Thresh: number };
  seeds: number[];
  datasets: Array<{ seed: number; rows: ParityRow[] }>;
}

export interface TsProductionValidationReport {
  generatedAtUtc: string;
  sourceDataset: string;
  detectorModel: "ewma-hybrid-v2";
  seeds: number[];
  evaluatedCampaignDays: number;
  coreParityMatched: number;
  coreParityAgreementPct: number;
  microPooled: {
    precision: number;
    recall: number;
    f1: number;
    fpr: number;
    tp: number;
    fp: number;
    tn: number;
    fn: number;
  };
  macroSeedMean: {
    precision: number;
    recall: number;
    f1: number;
    fpr: number;
  };
  perSeed: Array<{
    seed: number;
    precision: number;
    recall: number;
    f1: number;
    fpr: number;
    tp: number;
    fp: number;
    tn: number;
    fn: number;
  }>;
  executionMs: number;
}

function toDailyRecords(rows: ParityRow[]): DailyAdRecord[] {
  return rows.map((r, idx) => ({
    id: `parity_${idx}_${r.campaignId}_${r.date}`,
    date: r.date,
    channel: r.channel,
    campaignId: r.campaignId,
    campaignName: r.campaignName,
    adGroup: "Holdout_Group",
    creativeId: `CR-${r.campaignId}`,
    creativeName: `${r.campaignName}_Creative`,
    creativeFormat: "Image",
    dailyBudget: r.dailyBudget,
    spend: r.spend,
    impressions: r.impressions,
    clicks: r.clicks,
    conversions: r.conversions,
    revenue: r.revenue,
    ga4Conversions: r.ga4Conversions,
    ga4Revenue: r.ga4Revenue,
    ga4ConversionsSource: "measured",
    ga4RevenueSource: "measured",
    ga4Source: "measured",
    targetRoas: r.targetRoas,
    targetCpa: r.targetCpa,
  }));
}

export function evaluateTsProductionEngine(
  parityData: ParityDatasetFile
): TsProductionValidationReport {
  let totalTest = 0;
  let agreed = 0;

  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  const perSeed: TsProductionValidationReport["perSeed"] = [];
  const t0 = performance.now();

  for (const ds of parityData.datasets) {
    const records = toDailyRecords(ds.rows);
    const tsCoreMap = runEwmaHybridV2ParityCore(records, {
      alpha: parityData.fixedParams.alpha,
      lMult: parityData.fixedParams.L,
      ga4Thresh: parityData.fixedParams.ga4Thresh,
    });

    const alerts = detectAnomalies(records, DEFAULT_ANOMALY_THRESHOLDS, {
      evaluationWindowDays: 45,
      model: "ewma-hybrid-v2",
    });
    const flaggedKeys = new Set(
      alerts.map((a) => `${a.campaignId}_${a.detectedAt}`)
    );

    let stp = 0;
    let sfp = 0;
    let stn = 0;
    let sfn = 0;
    for (const r of ds.rows) {
      if (r.split !== "test") continue;
      totalTest++;
      const key = `${r.campaignId}_${r.date}`;
      const tsCorePred = tsCoreMap.get(key) ?? 0;
      if (tsCorePred === r.pyPred) agreed++;

      const pred = flaggedKeys.has(key) ? 1 : 0;
      if (r.isAnomaly === 1 && pred === 1) stp++;
      else if (r.isAnomaly === 0 && pred === 1) sfp++;
      else if (r.isAnomaly === 0 && pred === 0) stn++;
      else sfn++;
    }
    tp += stp;
    fp += sfp;
    tn += stn;
    fn += sfn;

    const sp = stp + sfp > 0 ? (stp / (stp + sfp)) * 100 : 0;
    const sr = stp + sfn > 0 ? (stp / (stp + sfn)) * 100 : 0;
    const sf1 = sp + sr > 0 ? (2 * sp * sr) / (sp + sr) : 0;
    const sfpr = sfp + stn > 0 ? (sfp / (sfp + stn)) * 100 : 0;
    perSeed.push({
      seed: ds.seed,
      precision: Math.round(sp * 100) / 100,
      recall: Math.round(sr * 100) / 100,
      f1: Math.round(sf1 * 100) / 100,
      fpr: Math.round(sfpr * 100) / 100,
      tp: stp,
      fp: sfp,
      tn: stn,
      fn: sfn,
    });
  }

  const executionMs = Math.round((performance.now() - t0) * 100) / 100;
  const agreementPct =
    totalTest > 0 ? Math.round((agreed / totalTest) * 10000) / 100 : 0;

  const microP = tp + fp > 0 ? Math.round((tp / (tp + fp)) * 10000) / 100 : 0;
  const microR = tp + fn > 0 ? Math.round((tp / (tp + fn)) * 10000) / 100 : 0;
  const microF1 =
    microP + microR > 0
      ? Math.round(((2 * microP * microR) / (microP + microR)) * 100) / 100
      : 0;
  const microFpr =
    fp + tn > 0 ? Math.round((fp / (fp + tn)) * 10000) / 100 : 0;

  const avg = (arr: number[]) =>
    arr.length > 0
      ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 100) / 100
      : 0;

  return {
    generatedAtUtc: new Date().toISOString(),
    sourceDataset: "research/holdout_parity_dataset.json",
    detectorModel: "ewma-hybrid-v2",
    seeds: parityData.seeds,
    evaluatedCampaignDays: totalTest,
    coreParityMatched: agreed,
    coreParityAgreementPct: agreementPct,
    microPooled: {
      precision: microP,
      recall: microR,
      f1: microF1,
      fpr: microFpr,
      tp,
      fp,
      tn,
      fn,
    },
    macroSeedMean: {
      precision: avg(perSeed.map((m) => m.precision)),
      recall: avg(perSeed.map((m) => m.recall)),
      f1: avg(perSeed.map((m) => m.f1)),
      fpr: avg(perSeed.map((m) => m.fpr)),
    },
    perSeed,
    executionMs,
  };
}
