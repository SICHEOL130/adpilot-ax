"use client";

import React, { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LineChart,
  Line,
} from "recharts";
import {
  FlaskConical,
  AlertTriangle,
  Info,
  CheckCircle2,
  Clock,
  Cpu,
  BarChart3,
  Scale,
  Bot,
  FileText,
} from "lucide-react";
import { getResearchSummary } from "@/lib/research-metrics";
import { useAdPilot } from "@/context/AdPilotContext";
import { aggregateByCreative, formatCompactKRW, formatKRW } from "@/lib/metrics";
import { runTwoProportionZTest, validateAbGroups } from "@/lib/ab-testing";
import {
  CHART_AXIS_PROPS,
  CHART_GRID_PROPS,
  CHART_TOOLTIP_STYLE,
  getChannelColor,
  SHARP_PALETTE,
} from "@/lib/chart-theme";
import { ResearchReportTab } from "./research/ResearchReportTab";

type ResearchTab =
  | "anomaly"
  | "forecast"
  | "budget"
  | "agent"
  | "ab"
  | "report";

type ForecastTargetKey = "spend" | "conversions" | "revenue" | "roas";

const TABS: {
  id: ResearchTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "anomaly", label: "Anomaly Detection", icon: AlertTriangle },
  { id: "forecast", label: "Performance Prediction", icon: BarChart3 },
  { id: "budget", label: "Budget Optimization", icon: Scale },
  { id: "agent", label: "Agent Evaluation", icon: Bot },
  { id: "ab", label: "A/B Testing", icon: FlaskConical },
  { id: "report", label: "Research Report", icon: FileText },
];

export function ResearchLabView() {
  const { records, dataSourceMode } = useAdPilot();
  const [activeTab, setActiveTab] = useState<ResearchTab>("anomaly");
  const [forecastTarget, setForecastTarget] =
    useState<ForecastTargetKey>("spend");

  // 실시간 웹 A/B 테스트 상태 (현재 로드된 데이터셋의 소재 목록 기반)
  const creatives = useMemo(() => aggregateByCreative(records), [records]);
  const [creativeAId, setCreativeAId] = useState<string>(
    creatives[0]?.creativeId ?? ""
  );
  const [creativeBId, setCreativeBId] = useState<string>(
    creatives[1]?.creativeId ?? creatives[0]?.creativeId ?? ""
  );
  const [abMetric, setAbMetric] = useState<"CTR" | "CVR">("CTR");

  const selectedA =
    creatives.find((c) => c.creativeId === creativeAId) ?? creatives[0];
  const selectedB =
    creatives.find((c) => c.creativeId === creativeBId) ??
    creatives[1] ??
    creatives[0];

  const liveAbAnalysis = useMemo(() => {
    if (!selectedA || !selectedB || selectedA.creativeId === selectedB.creativeId) return { result: null, error: null };
    const toGroup = (creative: typeof selectedA) => ({
      name: creative.creativeName,
      trials: abMetric === "CTR" ? creative.impressions : creative.clicks,
      successes: abMetric === "CTR" ? creative.clicks : creative.conversions,
    });
    const a = toGroup(selectedA);
    const b = toGroup(selectedB);
    const error = validateAbGroups(a, b);
    return error ? { result: null, error } : { result: runTwoProportionZTest(a, b, abMetric), error: null };
  }, [selectedA, selectedB, abMetric]);
  const liveAbResult = liveAbAnalysis.result;

  const {
    metadata,
    anomalyDetection,
    performanceForecast,
    budgetOptimization,
    agentEvaluation,
    abTesting,
    models,
    independentValidation: indVal,
    tsProductionValidation: tsVal,
    bestForecast,
  } = getResearchSummary();

  const activeForecast = performanceForecast.targets[forecastTarget];

  return (
    <div className="space-y-4">
      {/* 연구 재현성 메타데이터 헤더 (Sharp Benchmark 스타일 · 모든 수치 JSON 동적 로드) */}
      <div className="ax-card overflow-hidden">
        <div className="p-5 space-y-2.5 bg-[#fcfdfd] border-l-4 border-l-[#bef759]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="sharp-badge-dark">
                PRE-COMPUTED BENCHMARK · Research Lab
              </span>
              <span className="sharp-badge-data">
                LIVE A/B: {dataSourceMode === "demo" ? "DEMO DATA" : "UPLOADED DATA"}
              </span>
              <span className="text-[11px] text-[#737e7b] font-mono">
                Python {metadata.pythonVersion} · scikit-learn{" "}
                {metadata.libraries["scikit-learn"]} · XGBoost{" "}
                {metadata.libraries.xgboost} · SciPy {metadata.libraries.scipy} ·
                statsmodels {metadata.libraries.statsmodels}
              </span>
            </div>
            <span className="font-mono text-[10.5px] text-[#737e7b] tabular-nums">
              RUN {metadata.generatedAtUtc.slice(0, 19).replace("T", " ")} UTC · {metadata.totalExperimentSeconds}s
            </span>
          </div>
          <p className="text-xs text-[#45504d] leading-relaxed">
            {metadata.dataOriginNotice} (※ A/B Testing 상단 검정기만 현재 로드·업로드된 실시간 데이터를 사용하며, 나머지 연구 표·차트는 <code className="px-1 py-0.5 rounded bg-[#eef1f0] text-[#121716]">src/data/research-results.json</code>에서 동적으로 불러오는 사전 계산 벤치마크입니다.)
          </p>
        </div>

        {/* Benchmark 스타일 핵심 연구 성과 하이라이트 스트립 (하드코딩 0건) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-[#dee3e2] divide-y lg:divide-y-0 lg:divide-x divide-[#dee3e2] bg-white tabular-nums">
          <div className="px-4 py-3">
            <div className="ax-index-label">01 · ANOMALY ({metadata.randomSeeds.length}-SEED)</div>
            <div className="text-xl ax-kpi-value text-[#007e60] mt-1">
              {models.ewmaV2.f1Mean}% F1
            </div>
            <div className="text-[11px] text-[#737e7b] mt-0.5">
              EWMA-Hybrid v2 · FPR {models.ewmaV2.fprMean}%
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="ax-index-label">02 · ENGINE PARITY</div>
            <div className="text-xl ax-kpi-value mt-1">
              {tsVal.coreParityAgreementPct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-[#737e7b] mt-0.5">
              {tsVal.coreParityMatched.toLocaleString()}/{tsVal.evaluatedCampaignDays.toLocaleString()} 일치 · TS Micro F1 {tsVal.microPooled.f1}%
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="ax-index-label">03 · FORECAST (SPEND)</div>
            <div className="text-xl ax-kpi-value mt-1">
              R² {bestForecast.spend.r2}
            </div>
            <div className="text-[11px] text-[#737e7b] mt-0.5">
              5-Fold Rolling Backtest · {bestForecast.spend.model}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="ax-index-label">04 · SLSQP (SIMULATED)</div>
            <div className="text-xl ax-kpi-value text-[#007e60] mt-1">
              +{budgetOptimization.liftSummary.simulatedRevenueDiffVsBaselinePct}%
            </div>
            <div className="text-[11px] text-[#737e7b] mt-0.5">
              {budgetOptimization.problemFormulation.multiStartLogs.length}/{budgetOptimization.problemFormulation.multiStartLogs.length} 동일 수렴 · 오차 {budgetOptimization.problemFormulation.multiStartSpreadKrw}원 (모형 내)
            </div>
          </div>
        </div>
      </div>

      {/* 6개 연구 탭 네비게이션 (Sharp 세그먼트 필) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="ax-segment-group">
          {TABS.map((t, idx) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`ax-segment-btn ${
                  active ? "ax-segment-btn-active" : ""
                }`}
              >
                <span
                  className={`font-mono text-[10px] ${
                    active ? "text-[#bef759]" : "text-[#737e7b]"
                  }`}
                >
                  0{idx + 1}
                </span>
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ================= TAB 1: ANOMALY DETECTION ================= */}
      {activeTab === "anomaly" && (
        <div className="space-y-4">
          {/* 연구 설계 요약 */}
          <div className="ax-card p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <div className="font-semibold text-[#121716]">분석 목적 및 데이터</div>
              <p className="text-[#45504d] mt-1 leading-relaxed">
                {metadata.randomSeeds.length}개 독립 시드 × 180일 × 9개 캠페인(추세·주말/월초 계절성·약/중/강 이상 주입)에서 {models.count}종 이상 탐지 모델의 일반화 성능과 속도·유형별 탐지력을 비교합니다.
              </p>
            </div>
            <div>
              <div className="font-semibold text-[#121716]">데이터 누수 방지 설계</div>
              <p className="text-[#45504d] mt-1 leading-relaxed">
                {anomalyDetection.experimentSetup.splitPolicy}.{" "}
                {anomalyDetection.experimentSetup.leakagePrevention}
              </p>
            </div>
            <div>
              <div className="font-semibold text-[#121716]">핵심 해석 및 운영 모델 연결</div>
              <p className="text-[#45504d] mt-1 leading-relaxed">
                강건 EWMA와 도메인 규칙을 결합한 <strong>EWMA-Hybrid v2</strong>가 {metadata.randomSeeds.length}-Seed F1{" "}
                <strong className="text-[#007e60]">{models.ewmaV2.f1Mean}%</strong>(FPR {models.ewmaV2.fprMean}%)로 {models.count}종 모델 중 최고 성능을 달성했으며, 미사용 독립 Holdout {indVal.seeds.length}시드 검증(+{indVal.f1GainPctPt}%p)을 거쳐 실시간 Diagnostics 기본 모델로 반영되었습니다.
              </p>
            </div>
          </div>

          {/* 독립 Holdout 3시드 운영 모델 선정 비교 카드 */}
          <div className="bg-[#f4f8f6] border border-[#b7ded2] rounded-[6px] p-4 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#121716]">
                독립 Holdout {indVal.seeds.length}개 신규 시드({indVal.seeds.join(", ")}) 운영 모델 선정 검증 ({indVal.evaluatedCampaignDays.toLocaleString()} 캠페인-일자)
              </div>
              <span className="sharp-badge-dark">
                채택 기본 모델: {indVal.selectedOperationalModel}
              </span>
            </div>
            <p className="text-[#45504d] leading-relaxed">
              {indVal.rationale}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 tabular-nums">
              {indVal.comparison.map((c) => (
                <div
                  key={c.model}
                  className={`p-3 rounded-[6px] border ${
                    c.model === indVal.selectedOperationalModel
                      ? "bg-white border-[#007e60]"
                      : "bg-white/80 border-[#dee3e2]"
                  }`}
                >
                  <div className="font-semibold text-[#121716]">{c.model}</div>
                  <div className="mt-1 text-[#45504d]">
                    Precision <strong>{c.precisionMean}%</strong> · Recall{" "}
                    <strong>{c.recallMean}%</strong> · F1{" "}
                    <strong className="text-[#007e60]">{c.f1Mean}%</strong> · FPR{" "}
                    <strong>{c.fprMean}%</strong> ({c.runtimeMsMean}ms)
                  </div>
                  <div className="text-[11px] font-mono text-[#737e7b] mt-0.5">
                    TP:{c.confusionMatrix.tp} · FP:{c.confusionMatrix.fp} · TN:
                    {c.confusionMatrix.tn} · FN:{c.confusionMatrix.fn}
                  </div>
                </div>
              ))}
            </div>
            <div className="p-2.5 rounded-[5px] bg-white border border-[#cde0d8] text-[11.5px] text-[#45504d] tabular-nums space-y-1">
              <div>
                <strong className="text-[#121716]">연구 엔진(시드별 평균) vs 운영 TS 엔진(전체 합산 / 시드별 평균) 구분 표기:</strong>{" "}
                독립 Holdout {indVal.seeds.length}시드({tsVal.evaluatedCampaignDays.toLocaleString()} 캠페인-일자) 코어 Parity는{" "}
                <strong className="text-[#007e60]">{tsVal.coreParityAgreementPct.toFixed(1)}% ({tsVal.coreParityMatched.toLocaleString()}/{tsVal.evaluatedCampaignDays.toLocaleString()})</strong> 일치합니다.
              </div>
              <div>
                • <strong className="text-[#121716]">Python 연구 EWMA-Hybrid v2 ({indVal.seeds.length}-시드별 평균):</strong> Precision {indVal.v2.precisionMean}% · Recall {indVal.v2.recallMean}% · <strong>F1 {indVal.v2.f1Mean}%</strong> · FPR {indVal.v2.fprMean}%
              </div>
              <div>
                • <strong className="text-[#121716]">TypeScript 운영 엔진(`detectAnomalies`, 확장 경보 포함) 전체 합산(Micro):</strong> Precision {tsVal.microPooled.precision}% · Recall {tsVal.microPooled.recall}% · <strong>F1 {tsVal.microPooled.f1}%</strong> · FPR {tsVal.microPooled.fpr}% (TP {tsVal.microPooled.tp} / FP {tsVal.microPooled.fp} / FN {tsVal.microPooled.fn}) · <em>({indVal.seeds.length}-시드별 평균 Macro: F1 {tsVal.macroSeedMean.f1}% · FPR {tsVal.macroSeedMean.fpr}%)</em>
              </div>
            </div>
          </div>

          {/* 6종 모델 성능 비교 테이블 */}
          <div className="ax-card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#dee3e2] flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#121716]">
                Holdout Test 캠페인·일자 단위 성능 비교 ({metadata.randomSeeds.length} Seeds 평균 ± 표준편차, 총 {anomalyDetection.experimentSetup.evaluatedTestCampaignDaysTotal.toLocaleString()} 캠페인-일자)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs tabular-nums">
                <thead>
                  <tr className="bg-[#f8faf9] border-b border-[#dee3e2] text-[#737e7b]">
                    <th className="py-2.5 px-3 text-left font-medium">모델</th>
                    <th className="py-2.5 px-3 text-right font-medium">Precision</th>
                    <th className="py-2.5 px-3 text-right font-medium">Recall</th>
                    <th className="py-2.5 px-3 text-right font-medium">F1 Score</th>
                    <th className="py-2.5 px-3 text-right font-medium">FPR</th>
                    <th className="py-2.5 px-3 text-right font-medium">실행시간</th>
                    <th className="py-2.5 px-3 text-center font-medium">Confusion Matrix (TP / FP / TN / FN)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1f0]">
                  {anomalyDetection.models.map((m) => (
                    <tr key={m.model} className="hover:bg-[#f8faf9]">
                      <td className="py-2.5 px-3 font-semibold text-[#121716]">
                        {m.model}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {m.precisionMean}%{" "}
                        <span className="text-[#737e7b]">±{m.precisionStd}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {m.recallMean}%{" "}
                        <span className="text-[#737e7b]">±{m.recallStd}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-[#007e60]">
                        {m.f1Mean}%{" "}
                        <span className="text-[#737e7b] font-normal">
                          ±{m.f1Std}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">{m.fprMean}%</td>
                      <td className="py-2.5 px-3 text-right">
                        {m.runtimeMsMean}ms
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-[11px] text-[#45504d]">
                        TP:{m.confusionMatrix.tp} · FP:{m.confusionMatrix.fp} · TN:
                        {m.confusionMatrix.tn} · FN:{m.confusionMatrix.fn}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 차트 2단: 모델별 P/R/F1 바차트 + Holdout Test 일별 탐지 타임라인 (통일 Sharp 차트 테마) */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="ax-card p-4">
              <h3 className="text-sm font-semibold text-[#121716] mb-3">
                모델별 Precision / Recall / F1 Score (%) 비교
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={anomalyDetection.models}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis
                      dataKey="model"
                      interval={0}
                      tickFormatter={(v: string) => {
                        if (v.includes("EWMA-Hybrid")) return "EWMA v2";
                        if (v.includes("Legacy Hybrid")) return "Hybrid v1";
                        if (v.includes("Isolation")) return "IsoForest";
                        return v;
                      }}
                      {...CHART_AXIS_PROPS}
                    />
                    <YAxis domain={[0, 100]} {...CHART_AXIS_PROPS} unit="%" />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 11.5 }} />
                    <Bar dataKey="precisionMean" name="Precision" fill={SHARP_PALETTE.baseline} radius={[3, 3, 0, 0]} />
                    <Bar dataKey="recallMean" name="Recall" fill={SHARP_PALETTE.dataPrimary} radius={[3, 3, 0, 0]} />
                    <Bar dataKey="f1Mean" name="F1 Score" fill={SHARP_PALETTE.textPrimary} radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="ax-card p-4">
              <h3 className="text-sm font-semibold text-[#121716] mb-3">
                Holdout Test 일별 실제 이상 vs 모델 탐지 건수 (Seed {metadata.randomSeeds[0]})
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={anomalyDetection.holdoutTimeline}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v: string) => v.slice(5)}
                      {...CHART_AXIS_PROPS}
                    />
                    <YAxis allowDecimals={false} {...CHART_AXIS_PROPS} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 11.5 }} />
                    <Line type="monotone" dataKey="actual" name="실제 이상(Ground Truth)" stroke={SHARP_PALETTE.anomaly} strokeWidth={2.2} dot={false} />
                    <Line type="monotone" dataKey="ewmaHybridV2" name="EWMA-Hybrid v2" stroke={SHARP_PALETTE.dataPrimary} strokeWidth={2.0} dot={false} />
                    <Line type="monotone" dataKey="hybridV1" name="Legacy Hybrid v1" stroke={SHARP_PALETTE.textPrimary} strokeWidth={1.5} dot={false} />
                    <Line type="monotone" dataKey="isolationForest" name="Isolation Forest" stroke={SHARP_PALETTE.warning} strokeDasharray="4 3" strokeWidth={1.4} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* 이상 유형별 Recall 매트릭스 */}
          <div className="ax-card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#dee3e2]">
              <h3 className="text-sm font-semibold text-[#121716]">
                이상 유형별(6종) 및 강도별(mild/moderate/severe) Recall (%) 분해 평가
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs tabular-nums">
                <thead>
                  <tr className="bg-[#f8faf9] border-b border-[#dee3e2] text-[#737e7b]">
                    <th className="py-2 px-3 text-left font-medium">모델</th>
                    <th className="py-2 px-2 text-right font-medium">광고비 급증</th>
                    <th className="py-2 px-2 text-right font-medium">CTR 급락</th>
                    <th className="py-2 px-2 text-right font-medium">CPA 상승</th>
                    <th className="py-2 px-2 text-right font-medium">전환 0건</th>
                    <th className="py-2 px-2 text-right font-medium">클릭·CVR 복합</th>
                    <th className="py-2 px-2 text-right font-medium">GA4 괴리</th>
                    <th className="py-2 px-2 text-right font-medium border-l border-[#dee3e2]">Mild / Mod / Sev</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1f0]">
                  {anomalyDetection.models.map((m) => (
                    <tr key={m.model} className="hover:bg-[#f8faf9]">
                      <td className="py-2 px-3 font-semibold text-[#121716]">{m.model}</td>
                      <td className="py-2 px-2 text-right">{m.recallByType.SPEND_SPIKE}%</td>
                      <td className="py-2 px-2 text-right">{m.recallByType.CTR_DROP}%</td>
                      <td className="py-2 px-2 text-right">{m.recallByType.CPA_RISE}%</td>
                      <td className="py-2 px-2 text-right">{m.recallByType.CONVERSION_DROP_ZERO}%</td>
                      <td className="py-2 px-2 text-right font-semibold text-[#007e60]">
                        {m.recallByType.ABNORMAL_CLICK_CVR}%
                      </td>
                      <td className="py-2 px-2 text-right">{m.recallByType.GA4_DISCREPANCY}%</td>
                      <td className="py-2 px-2 text-right border-l border-[#dee3e2] text-[#45504d]">
                        {m.recallBySeverity.mild}% / {m.recallBySeverity.moderate}% / {m.recallBySeverity.severe}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: PERFORMANCE PREDICTION ================= */}
      {activeTab === "forecast" && (
        <div className="space-y-4">
          <div className="ax-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs space-y-1 max-w-2xl">
              <div className="font-semibold text-[#121716]">
                5-Fold Expanding-Window Rolling Origin Backtest (미래 실적 변수 누수 원천 차단)
              </div>
              <p className="text-[#45504d]">
                {performanceForecast.experimentSetup.excludedFutureLeakage}. 오직
                예측 시점 이전(t-1 이하)의 Lag/이동평균과 사전 확정 예산·캘린더 변수만 사용합니다.
              </p>
            </div>
            <div className="ax-segment-group">
              {(["spend", "conversions", "revenue", "roas"] as ForecastTargetKey[]).map(
                (t) => (
                  <button
                    key={t}
                    onClick={() => setForecastTarget(t)}
                    className={`ax-segment-btn uppercase ${
                      forecastTarget === t ? "ax-segment-btn-active" : ""
                    }`}
                  >
                    {t}
                  </button>
                )
              )}
            </div>
          </div>

          {/* 모델 성능 표 */}
          <div className="ax-card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#dee3e2]">
              <h3 className="text-sm font-semibold text-[#121716]">
                예측 대상: {activeForecast.label} — 4종 모델 Out-of-Sample 백테스트 성능
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs tabular-nums">
                <thead>
                  <tr className="bg-[#f8faf9] border-b border-[#dee3e2] text-[#737e7b]">
                    <th className="py-2.5 px-3 text-left font-medium">모델</th>
                    <th className="py-2.5 px-3 text-right font-medium">MAE</th>
                    <th className="py-2.5 px-3 text-right font-medium">RMSE</th>
                    <th className="py-2.5 px-3 text-right font-medium">MAPE (%)</th>
                    <th className="py-2.5 px-3 text-right font-medium">R²</th>
                    <th className="py-2.5 px-3 text-right font-medium">5-Fold 총 학습/예측 시간</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1f0]">
                  {activeForecast.models.map((m) => (
                    <tr key={m.model} className="hover:bg-[#f8faf9]">
                      <td className="py-2.5 px-3 font-semibold text-[#121716]">{m.model}</td>
                      <td className="py-2.5 px-3 text-right">{m.mae.toLocaleString()}</td>
                      <td className="py-2.5 px-3 text-right font-semibold">{m.rmse.toLocaleString()}</td>
                      <td className="py-2.5 px-3 text-right">{m.mape}%</td>
                      <td className="py-2.5 px-3 text-right font-bold text-[#007e60]">{m.r2}</td>
                      <td className="py-2.5 px-3 text-right text-[#737e7b]">{m.runtimeMs}ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 실제 vs 예측 차트 + Feature Importance */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <div className="xl:col-span-2 ax-card p-4">
              <h3 className="text-sm font-semibold text-[#121716] mb-3">
                실제값 vs 예측값 추이 (최근 35일 Out-of-Sample, {activeForecast.label})
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={activeForecast.series}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis dataKey="date" tickFormatter={(v: string) => v.slice(5)} {...CHART_AXIS_PROPS} />
                    <YAxis {...CHART_AXIS_PROPS} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 11.5 }} />
                    <Line type="monotone" dataKey="actual" name="Actual" stroke={SHARP_PALETTE.textPrimary} strokeWidth={2.2} dot={false} />
                    <Line type="monotone" dataKey="xgboost" name="XGBoost" stroke={SHARP_PALETTE.dataPrimary} strokeWidth={1.8} dot={false} />
                    <Line type="monotone" dataKey="randomForest" name="Random Forest" stroke="#7CB518" strokeWidth={1.6} dot={false} />
                    <Line type="monotone" dataKey="linearRegression" name="Linear Reg" stroke={SHARP_PALETTE.warning} strokeDasharray="4 3" strokeWidth={1.4} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="ax-card p-4">
              <h3 className="text-sm font-semibold text-[#121716] mb-3">
                상위 Feature Importance (XGBoost, %)
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activeForecast.featureImportance} layout="vertical">
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis type="number" {...CHART_AXIS_PROPS} unit="%" />
                    <YAxis type="category" dataKey="feature" width={110} {...CHART_AXIS_PROPS} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Bar dataKey="importancePct" name="중요도(%)" fill={SHARP_PALETTE.dataPrimary} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 3: BUDGET OPTIMIZATION ================= */}
      {activeTab === "budget" && (
        <div className="space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-[6px] p-3.5 text-xs text-amber-900 space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <Info className="w-4 h-4 text-amber-700" />
              수리적 최적화 모델 가정 및 시뮬레이션 고지
            </div>
            {budgetOptimization.assumptionsAndDisclaimer.map((d, i) => (
              <div key={i}>• {d}</div>
            ))}
          </div>

          <div className="ax-card p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <div className="font-semibold text-[#121716]">수리적 정식화 (Problem Formulation)</div>
              <div className="font-mono text-[11px] bg-[#f8faf9] border border-[#dee3e2] rounded-[5px] p-2.5 text-[#121716]">
                {budgetOptimization.problemFormulation.objective}
              </div>
              <ul className="list-disc pl-4 space-y-0.5 text-[#45504d]">
                {budgetOptimization.problemFormulation.constraints.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
              <div
                className={`text-[11px] font-medium ${
                  budgetOptimization.problemFormulation.solverConverged
                    ? "text-[#007e60]"
                    : "text-[#d94126]"
                }`}
              >
                Solver: {budgetOptimization.problemFormulation.solver} · 상태:{" "}
                <strong>{budgetOptimization.problemFormulation.solverStatus}</strong> (
                {budgetOptimization.problemFormulation.solverMessage})
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-semibold text-[#121716]">추정된 매체별 수확체감 지수 (β) 및 불확실성</div>
              <div className="grid grid-cols-2 gap-2 tabular-nums">
                {budgetOptimization.channelParameters.map((p) => (
                  <div key={p.channel} className="p-2.5 rounded-[5px] bg-[#f8faf9] border border-[#dee3e2]">
                    <div className="font-semibold text-[#121716] inline-flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-sm"
                        style={{ backgroundColor: getChannelColor(p.channel) }}
                      />
                      {p.channel}
                    </div>
                    <div className="text-[11px] text-[#45504d] mt-0.5">
                      탄력성 β = <strong>{p.beta}</strong> · 기존 ROAS {p.baselineRoas}%
                    </div>
                    <div className="text-[10.5px] text-[#737e7b]">
                      부트스트랩 95% 불확실성 ±{p.uncertaintyHalfWidthPct}%
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 4전략 비교표 */}
          <div className="ax-card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#dee3e2]">
              <h3 className="text-sm font-semibold text-[#121716]">
                예산 배분 전략별 기대 성과 비교 (동일 주간 총예산 제약)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs tabular-nums">
                <thead>
                  <tr className="bg-[#f8faf9] border-b border-[#dee3e2] text-[#737e7b]">
                    <th className="py-2.5 px-3 text-left font-medium">배분 전략</th>
                    <th className="py-2.5 px-3 text-right font-medium">총 예산</th>
                    <th className="py-2.5 px-3 text-right font-medium">기대 매출 (95% 신뢰구간)</th>
                    <th className="py-2.5 px-3 text-right font-medium">기대 전환</th>
                    <th className="py-2.5 px-3 text-right font-medium">기대 ROAS</th>
                    <th className="py-2.5 px-3 text-right font-medium">기대 CPA</th>
                    <th className="py-2.5 px-3 text-center font-medium">제약조건 충족</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1f0]">
                  {budgetOptimization.strategies.map((st) => (
                    <tr
                      key={st.strategy}
                      className={
                        st.strategy.includes("SLSQP")
                          ? "bg-[#eef7f4]/60 font-semibold"
                          : "hover:bg-[#f8faf9]"
                      }
                    >
                      <td className="py-2.5 px-3 text-[#121716]">{st.strategy}</td>
                      <td className="py-2.5 px-3 text-right">{formatCompactKRW(st.totalBudget)}</td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="text-[#121716] font-bold">
                          {formatCompactKRW(st.expectedRevenue)}
                        </div>
                        <div className="text-[10.5px] font-normal text-[#737e7b]">
                          [{formatCompactKRW(st.expectedRevenueCi95Low)} ~ {formatCompactKRW(st.expectedRevenueCi95High)}]
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">{st.expectedConversions}건</td>
                      <td className="py-2.5 px-3 text-right text-[#007e60] font-bold">{st.expectedRoas}%</td>
                      <td className="py-2.5 px-3 text-right">{formatKRW(st.expectedCpa)}</td>
                      <td className="py-2.5 px-3 text-center">
                        {st.constraintCheck.constraintsSatisfied ? (
                          <span className="px-2 py-0.5 rounded-[4px] bg-[#eef7f4] text-[#007e60] border border-[#b7ded2] text-[10.5px] font-semibold">
                            충족 (오차 {st.constraintCheck.maxConstraintViolation})
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-[4px] bg-red-50 text-red-700 border border-red-200 text-[10.5px] font-semibold">
                            위반 ({st.constraintCheck.boundViolations.join(", ")})
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 효율 프론티어 차트 */}
          <div className="ax-card p-4">
            <h3 className="text-sm font-semibold text-[#121716] mb-3">
              예산 규모별 효율 프론티어 (기존 배분 vs SciPy SLSQP 최적화, 단위: 만원)
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={budgetOptimization.efficientFrontier}>
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis dataKey="budgetMultiplier" {...CHART_AXIS_PROPS} />
                  <YAxis {...CHART_AXIS_PROPS} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: 11.5 }} />
                  <Line type="monotone" dataKey="baselineRevenueMan" name="기존 배분 매출(만원)" stroke={SHARP_PALETTE.baseline} strokeWidth={2} />
                  <Line type="monotone" dataKey="optimizedRevenueMan" name="SLSQP 최적화 매출(만원)" stroke={SHARP_PALETTE.dataPrimary} strokeWidth={2.4} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 4: AGENT EVALUATION ================= */}
      {activeTab === "agent" && (
        <div className="space-y-4">
          <div className="bg-[#f4f8f6] border border-[#cde0d8] rounded-[6px] p-3.5 text-xs text-[#121716] flex items-start gap-2">
            <Cpu className="w-4 h-4 text-[#007e60] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div>
                <strong>평가 투명성 원칙:</strong> {agentEvaluation.evaluationPolicy}
              </div>
              <div className="font-mono text-[11px] text-[#007e60]">
                Live LLM 실행 명령 (비용 상한 보호):{" "}
                <code>{agentEvaluation.liveEvalCliCommand}</code>
              </div>
            </div>
          </div>

          <div className="ax-card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#dee3e2]">
              <h3 className="text-sm font-semibold text-[#121716]">
                AI 에이전트 3방식 비교 평가 (동일 {agentEvaluation.questionCount}개 Ground-Truth 질문 기준 · 복수 수치 &amp; 업로드 커스텀 데이터 포함)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs tabular-nums">
                <thead>
                  <tr className="bg-[#f8faf9] border-b border-[#dee3e2] text-[#737e7b]">
                    <th className="py-2.5 px-3 text-left font-medium">방식</th>
                    <th className="py-2.5 px-3 text-center font-medium">실행 상태</th>
                    <th className="py-2.5 px-3 text-right font-medium">수치 정확도</th>
                    <th className="py-2.5 px-3 text-right font-medium">근거 일치율</th>
                    <th className="py-2.5 px-3 text-right font-medium">근거 없는 주장</th>
                    <th className="py-2.5 px-3 text-right font-medium">도구 선택</th>
                    <th className="py-2.5 px-3 text-right font-medium">평균 응답</th>
                    <th className="py-2.5 px-3 text-right font-medium">API 비용</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1f0]">
                  {agentEvaluation.comparison.map((row) => (
                    <tr key={row.method} className="align-top">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-[#121716]">{row.method}</div>
                        <div className="text-[11px] text-[#737e7b] mt-0.5 max-w-sm">
                          {row.statusReason}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] text-[10.5px] font-semibold ${
                            row.status === "EXECUTED"
                              ? "bg-[#eef7f4] text-[#007e60] border border-[#b7ded2]"
                              : "bg-[#f4f6f5] text-[#45504d] border border-[#dee3e2]"
                          }`}
                        >
                          {row.status === "EXECUTED" ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          {row.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold">
                        {row.numericAccuracyPct !== null ? `${row.numericAccuracyPct}%` : "미실행"}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {row.evidenceAlignmentPct !== null ? `${row.evidenceAlignmentPct}%` : "미실행"}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {row.unsupportedClaimRatePct !== null ? `${row.unsupportedClaimRatePct}%` : "미실행"}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {row.toolSelectionAccuracyPct !== null ? `${row.toolSelectionAccuracyPct}%` : "미실행"}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {row.avgLatencyMs !== null ? `${row.avgLatencyMs}ms` : "미실행"}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {row.apiCostUsd !== null ? `$${row.apiCostUsd}` : "미실행"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 12개 검증 질문 상세 로그 */}
          <div className="ax-card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#dee3e2]">
              <h3 className="text-sm font-semibold text-[#121716]">
                방식 B (결정론적 분석 엔진) {agentEvaluation.questionCount}개 질문 실제 실행 및 독립 Ground-Truth 파싱 대조 로그
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-xs">
                <thead>
                  <tr className="bg-[#f8faf9] border-b border-[#dee3e2] text-[#737e7b]">
                    <th className="py-2 px-3 text-left font-medium w-[110px]">ID / 데이터</th>
                    <th className="py-2 px-3 text-left font-medium w-[230px]">평가 질문</th>
                    <th className="py-2 px-3 text-left font-medium w-[195px]">호출 도구 (시간)</th>
                    <th className="py-2 px-3 text-left font-medium min-w-[320px]">독립 Ground Truth vs 실제 응답</th>
                    <th className="py-2 px-3 text-center font-medium w-[115px]">수치 / 근거</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1f0] align-top">
                  {agentEvaluation.deterministicQuestionLogs.map((q) => (
                    <tr key={q.id}>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#121716]">{q.id}</div>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-[4px] bg-[#f4f6f5] text-[#45504d]">
                          {q.dataset === "uploaded_custom" ? "업로드 커스텀" : "연구 180일"}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-[#121716] break-words whitespace-normal">{q.question}</td>
                      <td className="py-2 px-3 whitespace-nowrap font-mono text-[11px] text-[#007e60]">
                        {q.selectedTool}()
                        <div className="text-[10px] text-[#737e7b]">{q.latencyMs}ms</div>
                      </td>
                      <td className="py-2 px-3 text-[#45504d] space-y-0.5 break-words whitespace-normal">
                        <div>
                          <span className="font-semibold text-[#121716]">GT:</span> {q.groundTruth}
                        </div>
                        <div className="text-[11px] text-[#737e7b]">
                          <span className="font-semibold text-[#121716]">실제:</span> {q.actualAnswer}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-[4px] text-[10.5px] font-semibold border ${
                            q.numericAccurate
                              ? "bg-[#eef7f4] text-[#007e60] border-[#b7ded2]"
                              : "bg-amber-50 text-amber-800 border-amber-200"
                          }`}
                        >
                          {q.numericAccurate ? `PASS (${q.matchedNumbers})` : `DIFF (${q.matchedNumbers})`}
                        </span>
                        <div className="text-[10px] text-[#737e7b] mt-1">
                          근거일치: {q.grounded ? "OK" : "FAIL"}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 5: A/B TESTING ================= */}
      {activeTab === "ab" && (
        <div className="space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-[6px] p-3.5 text-xs text-amber-950 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong>관찰 데이터 인과 단정 금지 고지:</strong>{" "}
              {abTesting.observationalDisclaimer}
            </div>
          </div>

          {/* 실시간 웹 인터랙티브 A/B 검정기 (현재 로드/업로드된 소재 데이터 즉시 검정) */}
          <div className="ax-card p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="sharp-badge-data">LIVE DATASET</span>
                  <h3 className="text-sm font-semibold text-[#121716]">
                    실시간 광고 소재 A/B 통계 검정기 ({dataSourceMode === "demo" ? "DEMO 데이터" : "업로드 데이터"})
                  </h3>
                </div>
                <p className="text-xs text-[#737e7b] mt-1">
                  서로 다른 두 소재를 선택하면 표본 조건을 확인하고 Two-Proportion Z-Test, p-value, 95% 신뢰구간, Cohen&apos;s h, 검정력·필요 표본 수를 실시간 계산합니다. 성공·실패 빈도가 부족하면 검정을 보류합니다.
                </p>
              </div>
              <div className="ax-segment-group">
                {(["CTR", "CVR"] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setAbMetric(m)}
                    className={`ax-segment-btn ${
                      abMetric === m ? "ax-segment-btn-active" : ""
                    }`}
                  >
                    {m} 검정
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-medium text-[#45504d]">소재 A (대조군, Control)</span>
                <select
                  value={selectedA?.creativeId ?? ""}
                  onChange={(e) => setCreativeAId(e.target.value)}
                  className="sharp-input w-full px-2.5 py-2"
                >
                  {creatives.map((c) => (
                    <option key={c.creativeId} value={c.creativeId}>
                      [{c.channel}] {c.creativeName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium text-[#45504d]">소재 B (비교군, Variant)</span>
                <select
                  value={selectedB?.creativeId ?? ""}
                  onChange={(e) => setCreativeBId(e.target.value)}
                  className="sharp-input w-full px-2.5 py-2"
                >
                  {creatives.map((c) => (
                    <option key={c.creativeId} value={c.creativeId}>
                      [{c.channel}] {c.creativeName}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {creatives.length < 2 ? (
              <div className="p-4 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2] text-xs text-[#45504d] text-center">
                현재 데이터셋에 비교 가능한 서로 다른 소재가 {creatives.length}개뿐이어서 A/B 두 비율 검정을 수행할 수 없습니다. 2개 이상 소재가 포함된 데이터를 로드해 주세요.
              </div>
            ) : selectedA?.creativeId === selectedB?.creativeId ? (
              <div className="p-4 rounded-[6px] bg-amber-50 border border-amber-200 text-xs text-amber-900 text-center">
                소재 A와 소재 B가 동일하게 선택되었습니다. 서로 다른 두 소재를 선택해야 유의성 검정이 의미를 가집니다.
              </div>
            ) : liveAbAnalysis.error ? (
              <div role="status" className="p-4 rounded-[6px] bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <strong>검정 보류</strong> · {liveAbAnalysis.error}
              </div>
            ) : liveAbResult && (
              <div className="space-y-3">
                <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2] text-xs space-y-1 text-[#121716]">
                  <div>• {liveAbResult.nullHypothesis}</div>
                  <div>• {liveAbResult.altHypothesis}</div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs tabular-nums">
                  <div className="p-3 rounded-[6px] border border-[#dee3e2] bg-white">
                    <div className="text-[#737e7b]">A vs B 관측 {liveAbResult.metricLabel}</div>
                    <div className="text-base font-bold text-[#121716] mt-1">
                      {(liveAbResult.groupA.rate * 100).toFixed(2)}% vs{" "}
                      {(liveAbResult.groupB.rate * 100).toFixed(2)}%
                    </div>
                    <div className="text-[11px] text-[#737e7b]">
                      상대 변화:{" "}
                      {liveAbResult.relativeLiftPct !== null
                        ? `${liveAbResult.relativeLiftPct > 0 ? "+" : ""}${liveAbResult.relativeLiftPct.toFixed(2)}%`
                        : "—"}
                    </div>
                  </div>

                  <div className="p-3 rounded-[6px] border border-[#dee3e2] bg-white">
                    <div className="text-[#737e7b]">Z-통계량 / P-value</div>
                    <div className="text-base font-bold text-[#007e60] mt-1">
                      p = {liveAbResult.pValue < 0.0001 ? "< 0.0001" : liveAbResult.pValue.toFixed(4)}
                    </div>
                    <div className="text-[11px] text-[#737e7b]">
                      Z = {liveAbResult.zStatistic.toFixed(3)} ·{" "}
                      {liveAbResult.isSignificantAt05 ? "α=0.05 유의" : "유의하지 않음"}
                    </div>
                  </div>

                  <div className="p-3 rounded-[6px] border border-[#dee3e2] bg-white">
                    <div className="text-[#737e7b]">차이의 95% 신뢰구간 (%p)</div>
                    <div className="text-base font-bold text-[#121716] mt-1">
                      [{(liveAbResult.ci95Low * 100).toFixed(3)}, {(liveAbResult.ci95High * 100).toFixed(3)}]
                    </div>
                    <div className="text-[11px] text-[#737e7b]">
                      Cohen&apos;s h = {liveAbResult.cohensH.toFixed(4)} ({liveAbResult.effectSizeLabel})
                    </div>
                  </div>

                  <div className="p-3 rounded-[6px] border border-[#dee3e2] bg-white">
                    <div className="text-[#737e7b]">사후 검정력 / 필요 표본</div>
                    <div className="text-base font-bold text-[#121716] mt-1">
                      Power {(liveAbResult.achievedPower * 100).toFixed(1)}%
                    </div>
                    <div className="text-[11px] text-[#737e7b]">
                      80% 검정력 필요 N:{" "}
                      {liveAbResult.requiredSamplePerGroup80Power
                        ? liveAbResult.requiredSamplePerGroup80Power.toLocaleString()
                        : "—"}
                      /그룹
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Python statsmodels 동일 캠페인 소재 쌍 벤치마크 표 */}
          <div className="ax-card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#dee3e2] flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#121716]">
                Python statsmodels 동일 캠페인 내 소재 쌍 검정 결과 (90일 샘플 CSV 기준)
              </h3>
              <span className="sharp-badge-dark">PRE-COMPUTED</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs tabular-nums">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-3 text-left font-medium">캠페인 / 비교 소재</th>
                    <th className="py-2 px-3 text-right font-medium">CTR (A vs B)</th>
                    <th className="py-2 px-3 text-right font-medium">CTR p-value</th>
                    <th className="py-2 px-3 text-right font-medium">CVR (A vs B)</th>
                    <th className="py-2 px-3 text-right font-medium">CVR p-value</th>
                    <th className="py-2 px-3 text-right font-medium">CVR Power</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {abTesting.campaignCreativeComparisons.map((c) => (
                    <tr key={c.campaignName}>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{c.campaignName}</div>
                        <div className="text-[11px] text-slate-500">
                          {c.ctrTest.groupA.name} vs {c.ctrTest.groupB.name}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {c.ctrTest.groupA.ratePct}% vs {c.ctrTest.groupB.ratePct}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {c.ctrTest.pValue.toFixed(4)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {c.cvrTest.groupA.ratePct}% vs {c.cvrTest.groupB.ratePct}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {c.cvrTest.pValue.toFixed(4)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {(c.cvrTest.achievedPower * 100).toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 6: RESEARCH REPORT ================= */}
      {activeTab === "report" && <ResearchReportTab />}
    </div>
  );
}
