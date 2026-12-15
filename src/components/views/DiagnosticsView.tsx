"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  SlidersHorizontal,
  RotateCcw,
  PlusCircle,
  Info,
  ShieldCheck,
  Search,
} from "lucide-react";
import { useAdPilot } from "@/context/AdPilotContext";
import { AdChannel, AnomalyStatus, CampaignSetting } from "@/lib/types";
import { getResearchSummary } from "@/lib/research-metrics";
import { getChannelColor } from "@/lib/chart-theme";

export function DiagnosticsView() {
  const research = getResearchSummary();
  const {
    anomalies,
    updateAnomalyStatus,
    detectorModel,
    setDetectorModel,
    thresholds,
    setThresholds,
    resetThresholds,
    benchmark,
    auditSummary,
    addCampaignSetting,
    resetCampaignSettings,
    dataSourceMode,
  } = useAdPilot();

  const [tab, setTab] = useState<"anomalies" | "audit">("anomalies");
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [anomalySearch, setAnomalySearch] = useState<string>("");
  const [auditSeverityFilter, setAuditSeverityFilter] = useState<string>("all");
  const [auditSearch, setAuditSearch] = useState<string>("");
  const [showAddForm, setShowAddForm] = useState(false);

  // 신규 캠페인 검수 체험 폼 상태
  const [newCampaign, setNewCampaign] = useState<CampaignSetting>({
    campaignId: `CMP-CUSTOM-${Math.floor(Math.random() * 900 + 100)}`,
    campaignName: "신규_겨울프로모션_테스트",
    channel: "Meta Ads",
    status: "Draft",
    objective: "Conversion",
    startDate: "2026-12-25",
    endDate: "2026-12-20",
    dailyBudget: 300000,
    totalBudget: 3000000,
    targetAudience: "25-39세 여성",
    conversionEvent: "",
    landingUrl: "https://shop.example-brand.kr/promo",
    utmSource: "",
    utmMedium: "",
    utmCampaign: "",
    productName: "루미에르 세럼",
    productPrice: 55000,
    adHeadline: "루미에르 세럼 39,000원 특가",
    adCopy: "무조건 100% 만족 보장 세럼!",
    targetRoas: 350,
    targetCpa: 20000,
  });

  const filteredAnomalies = anomalies.filter((a) => {
    if (severityFilter !== "all" && a.severity !== severityFilter) return false;
    const q = anomalySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      a.campaignName.toLowerCase().includes(q) ||
      a.channel.toLowerCase().includes(q) ||
      a.metricName.toLowerCase().includes(q) ||
      a.type.toLowerCase().includes(q)
    );
  });

  const filteredIssues = auditSummary.issues.filter((i) => {
    if (auditSeverityFilter !== "all" && i.severity !== auditSeverityFilter)
      return false;
    const q = auditSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      i.campaignName.toLowerCase().includes(q) ||
      i.channel.toLowerCase().includes(q) ||
      i.ruleName.toLowerCase().includes(q) ||
      i.detail.toLowerCase().includes(q)
    );
  });

  const handleAddCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    addCampaignSetting({
      ...newCampaign,
      campaignId: `CMP-CUSTOM-${Date.now().toString().slice(-4)}`,
    });
    setShowAddForm(false);
  };

  return (
    <div className="space-y-4">
      {/* 탭 전환 (Formation 세그먼트 필) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="ax-segment-group">
          <button
            onClick={() => setTab("anomalies")}
            className={`ax-segment-btn ${
              tab === "anomalies" ? "ax-segment-btn-active" : ""
            }`}
          >
            성과 이상 탐지 ({anomalies.length}건)
          </button>
          <button
            onClick={() => setTab("audit")}
            className={`ax-segment-btn ${
              tab === "audit" ? "ax-segment-btn-active" : ""
            }`}
          >
            캠페인 세팅 자동 검수 (오류 {auditSummary.errorCount} / 경고{" "}
            {auditSummary.warningCount})
          </button>
        </div>

        {tab === "anomalies" && dataSourceMode === "demo" && (
          <div className="flex items-center gap-3 text-[11px] bg-white border border-[#dee3e2] rounded-md px-3 py-1.5 tabular-nums">
            <span className="ax-index-label">BENCHMARK</span>
            <span className="text-[#007e60] font-semibold">
              Precision {benchmark.precision}%
            </span>
            <span className="text-[#121716] font-semibold">
              Recall {benchmark.recall}%
            </span>
            <span className="text-[#5a6562]">
              FPR {benchmark.falsePositiveRate}%
            </span>
            <span className="text-[#8a9491]">({benchmark.executionMs}ms)</span>
          </div>
        )}
      </div>

      {/* 탭 1: 이상 탐지 */}
      {tab === "anomalies" && (
        <div className="space-y-4">
          {/* 실시간 운영 모델 선택 배너 (연구 결과 JSON 동적 연동 -> 운영 연결) */}
          <div className="ax-card bg-[#f5f7f6] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
            <div className="space-y-1 text-[#121716]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="sharp-badge-dark">
                  실시간 운영 분석 ({dataSourceMode === "demo" ? "DEMO" : "업로드"})
                </span>
                <span className="font-semibold">
                  운영 탐지 모델:{" "}
                  {detectorModel === "ewma-hybrid-v2"
                    ? "EWMA-Hybrid v2 (독립 Holdout 검증 채택 기본 모델)"
                    : "Legacy Hybrid v1 (Rolling Z-Score 비교 모델)"}
                </span>
              </div>
              <p className="text-[11.5px] text-[#525d5a] leading-relaxed">
                Research Lab Python 연구 벤치마크(3-시드 평균 F1{" "}
                {research.independentValidation.v2.f1Mean}%)와 구분되는{" "}
                <strong className="text-[#121716]">
                  실시간 TypeScript 운영 엔진(전체 합산 F1{" "}
                  {research.tsProductionValidation.microPooled.f1}% / 시드별 평균 F1{" "}
                  {research.tsProductionValidation.macroSeedMean.f1}%, 코어 Parity{" "}
                  {research.tsProductionValidation.coreParityAgreementPct}%)
                </strong>
                이며, 업로드한 CSV/Excel 데이터에도 즉시 적용됩니다.
              </p>
            </div>
            <div className="ax-segment-group shrink-0">
              <button
                onClick={() => setDetectorModel("ewma-hybrid-v2")}
                className={`ax-segment-btn ${
                  detectorModel === "ewma-hybrid-v2" ? "ax-segment-btn-active" : ""
                }`}
              >
                EWMA-Hybrid v2 (기본)
              </button>
              <button
                onClick={() => setDetectorModel("legacy-hybrid-v1")}
                className={`ax-segment-btn ${
                  detectorModel === "legacy-hybrid-v1" ? "ax-segment-btn-active" : ""
                }`}
              >
                Legacy Hybrid v1
              </button>
            </div>
          </div>

          {/* 탐지 임계값 사용자 조정 패널 */}
          <div className="ax-card p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#121716]">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#007e60]" />
                탐지 기준 실시간 조정 (
                {detectorModel === "ewma-hybrid-v2"
                  ? "EWMA-Hybrid v2 + 도메인 규칙"
                  : "Legacy Hybrid v1: 이동평균·Z-Score + 규칙"}
                )
              </div>
              <button
                onClick={resetThresholds}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
              >
                <RotateCcw className="w-3 h-3" />
                기본값 복원
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500 flex justify-between">
                  <span>Z-Score 기준</span>
                  <strong className="tabular-nums">
                    {thresholds.zScoreThreshold}σ
                  </strong>
                </span>
                <input
                  type="range"
                  min={1.2}
                  max={3.5}
                  step={0.1}
                  value={thresholds.zScoreThreshold}
                  onChange={(e) =>
                    setThresholds((t) => ({
                      ...t,
                      zScoreThreshold: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-[#007e60]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[#737e7b] flex justify-between">
                  <span>광고비 급증</span>
                  <strong className="tabular-nums text-[#121716]">
                    +{thresholds.spendSpikePct}%
                  </strong>
                </span>
                <input
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={thresholds.spendSpikePct}
                  onChange={(e) =>
                    setThresholds((t) => ({
                      ...t,
                      spendSpikePct: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-[#007e60]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[#737e7b] flex justify-between">
                  <span>CTR 급락</span>
                  <strong className="tabular-nums text-[#121716]">
                    {thresholds.ctrDropPct}%
                  </strong>
                </span>
                <input
                  type="range"
                  min={-60}
                  max={-15}
                  step={5}
                  value={thresholds.ctrDropPct}
                  onChange={(e) =>
                    setThresholds((t) => ({
                      ...t,
                      ctrDropPct: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-[#007e60]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[#737e7b] flex justify-between">
                  <span>CPA 상승</span>
                  <strong className="tabular-nums text-[#121716]">
                    +{thresholds.cpaRisePct}%
                  </strong>
                </span>
                <input
                  type="range"
                  min={20}
                  max={80}
                  step={5}
                  value={thresholds.cpaRisePct}
                  onChange={(e) =>
                    setThresholds((t) => ({
                      ...t,
                      cpaRisePct: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-[#007e60]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[#737e7b] flex justify-between">
                  <span>GA4 불일치</span>
                  <strong className="tabular-nums text-[#121716]">
                    ±{thresholds.ga4DiscrepancyPct}%
                  </strong>
                </span>
                <input
                  type="range"
                  min={10}
                  max={50}
                  step={5}
                  value={thresholds.ga4DiscrepancyPct}
                  onChange={(e) =>
                    setThresholds((t) => ({
                      ...t,
                      ga4DiscrepancyPct: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-[#007e60]"
                />
              </label>
            </div>
          </div>

          {/* 심각도 필터 및 검색 */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 flex-wrap">
              {["all", "critical", "high", "medium"].map((sev) => (
                <button
                  key={sev}
                  onClick={() => setSeverityFilter(sev)}
                  className={`px-2.5 py-1 rounded-[5px] font-medium capitalize transition-colors ${
                    severityFilter === sev
                      ? "bg-[#121716] text-white"
                      : "bg-white border border-[#dee3e2] text-[#45504d] hover:bg-[#f6f8f7]"
                  }`}
                >
                  {sev === "all" ? `전체 (${anomalies.length})` : sev}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#737e7b] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={anomalySearch}
                onChange={(e) => setAnomalySearch(e.target.value)}
                placeholder="캠페인·매체·지표 검색..."
                className="sharp-input w-full pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
          </div>

          {/* 이상 목록 테이블 */}
          <div className="ax-card overflow-hidden">
            {filteredAnomalies.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                현재 임계값 기준으로 탐지된 이상 징후가 없습니다.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1000px] text-xs">
                  <thead>
                    <tr className="bg-[#f8faf9] border-b border-[#dee3e2] text-[#737e7b]">
                      <th className="py-2.5 px-3 text-left font-medium w-[108px]">발생일 / 심각도</th>
                      <th className="py-2.5 px-3 text-left font-medium w-[210px]">매체 / 캠페인</th>
                      <th className="py-2.5 px-3 text-left font-medium w-[150px]">지표 / 변화</th>
                      <th className="py-2.5 px-3 text-left font-medium min-w-[230px]">탐지 근거</th>
                      <th className="py-2.5 px-3 text-left font-medium min-w-[210px]">추천 조치</th>
                      <th className="py-2.5 px-3 text-center font-medium w-[112px]">처리 상태</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAnomalies.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/70 align-top">
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="tabular-nums font-medium text-slate-900">
                            {a.detectedAt}
                          </div>
                          <span
                            className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                              a.severity === "critical"
                                ? "bg-red-100 text-red-700"
                                : a.severity === "high"
                                  ? "bg-orange-100 text-orange-700"
                                  : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {a.severity}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-[#121716]">
                            {a.campaignName}
                          </div>
                          <div className="text-[11px] text-[#737e7b] inline-flex items-center gap-1.5">
                            <span
                              className="w-1.5 h-1.5 rounded-sm"
                              style={{ backgroundColor: getChannelColor(a.channel) }}
                            />
                            {a.channel} · {a.type}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap tabular-nums">
                          <div className="font-semibold text-slate-800">
                            {a.metricName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {a.previousValue.toLocaleString()} →{" "}
                            <strong className="text-red-700">
                              {a.currentValue.toLocaleString()}
                            </strong>
                          </div>
                          {a.changePct !== null && (
                            <div className="text-[11px] font-semibold text-red-600">
                              {a.changePct > 0 ? "+" : ""}
                              {a.changePct}%
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[#45504d] leading-relaxed break-words whitespace-normal">
                          {a.evidence}
                        </td>
                        <td className="py-2.5 px-3 text-[#121716] leading-relaxed break-words whitespace-normal">
                          {a.recommendation}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <select
                            value={a.status}
                            onChange={(e) =>
                              updateAnomalyStatus(
                                a.id,
                                e.target.value as AnomalyStatus
                              )
                            }
                            className={`text-[11px] rounded-[5px] px-2 py-1 border font-medium ${
                              a.status === "resolved"
                                ? "bg-[#eef7f4] border-[#b7ded2] text-[#007e60]"
                                : a.status === "acknowledged"
                                  ? "bg-[#f4f7f5] border-[#cbd5d2] text-[#121716]"
                                  : "bg-white border-[#dee3e2] text-[#45504d]"
                            }`}
                          >
                            <option value="open">Open</option>
                            <option value="acknowledged">검토 중</option>
                            <option value="resolved">조치 완료</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 탭 2: 캠페인 세팅 자동 검수 */}
      {tab === "audit" && (
        <div className="space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-2 text-xs text-amber-900">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <div>
              <strong>랜딩 URL 검수 범위 고지:</strong> 본 자동 검수는 URL
              프로토콜/공백/UTM 파라미터 등 <strong>구문 형식 검증</strong>만
              수행하며, 외부 서버의 실제 HTTP 접속(200 OK) 여부는 검증하지 않습니다.
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-xs text-slate-500">검수 캠페인 수</div>
              <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {auditSummary.totalCampaigns}개
              </div>
            </div>
            <div className="bg-white border border-red-200 rounded-lg p-3.5">
              <div className="text-xs text-red-600 font-medium">오류 (Error)</div>
              <div className="text-xl font-bold text-red-700 mt-1 tabular-nums">
                {auditSummary.errorCount}건
              </div>
            </div>
            <div className="bg-white border border-amber-200 rounded-lg p-3.5">
              <div className="text-xs text-amber-700 font-medium">경고 (Warning)</div>
              <div className="text-xl font-bold text-amber-700 mt-1 tabular-nums">
                {auditSummary.warningCount}건
              </div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-lg p-3.5">
              <div className="text-xs text-emerald-700 font-medium">통과 캠페인</div>
              <div className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
                {auditSummary.passedCampaigns}개
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs">
              {["all", "error", "warning", "pass"].map((sev) => (
                <button
                  key={sev}
                  onClick={() => setAuditSeverityFilter(sev)}
                  className={`px-2.5 py-1 rounded font-medium ${
                    auditSeverityFilter === sev
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-200 text-slate-600"
                  }`}
                >
                  {sev === "all"
                    ? "전체"
                    : sev === "error"
                      ? "오류"
                      : sev === "warning"
                        ? "경고"
                        : "통과"}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="캠페인·검수 항목 검색..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                />
              </div>
              <button
                onClick={() => setShowAddForm(!showAddForm)}
                className="sharp-btn-accent"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                신규 캠페인 입력해 즉시 검수
              </button>
              <button
                onClick={resetCampaignSettings}
                className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-50"
              >
                {dataSourceMode === "demo" ? "샘플 초기화" : "입력 설정 초기화"}
              </button>
            </div>
          </div>

          {showAddForm && (
            <form
              onSubmit={handleAddCampaign}
              className="ax-card border-[#121716]/30 p-4 space-y-3 ax-panel-open"
            >
              <div className="text-xs font-semibold text-slate-900">
                캠페인 세팅 테스트 입력 (의도적 오류가 미리 채워져 있어 즉시 검출 체험 가능)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-600">캠페인명</span>
                  <input
                    value={newCampaign.campaignName}
                    onChange={(e) =>
                      setNewCampaign({ ...newCampaign, campaignName: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">매체</span>
                  <select
                    value={newCampaign.channel}
                    onChange={(e) =>
                      setNewCampaign({
                        ...newCampaign,
                        channel: e.target.value as AdChannel,
                      })
                    }
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                  >
                    <option>Google Ads</option>
                    <option>Meta Ads</option>
                    <option>Naver Search</option>
                    <option>Kakao Moment</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">등록 상품가 (원)</span>
                  <input
                    type="number"
                    value={newCampaign.productPrice}
                    onChange={(e) =>
                      setNewCampaign({
                        ...newCampaign,
                        productPrice: Number(e.target.value),
                      })
                    }
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">시작일</span>
                  <input
                    type="date"
                    value={newCampaign.startDate}
                    onChange={(e) =>
                      setNewCampaign({ ...newCampaign, startDate: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">종료일</span>
                  <input
                    type="date"
                    value={newCampaign.endDate}
                    onChange={(e) =>
                      setNewCampaign({ ...newCampaign, endDate: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">랜딩 URL</span>
                  <input
                    value={newCampaign.landingUrl}
                    onChange={(e) =>
                      setNewCampaign({ ...newCampaign, landingUrl: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </label>
                <label className="space-y-1 md:col-span-3">
                  <span className="text-slate-600">광고 제목 + 문구</span>
                  <input
                    value={newCampaign.adHeadline + " " + newCampaign.adCopy}
                    onChange={(e) =>
                      setNewCampaign({
                        ...newCampaign,
                        adHeadline: e.target.value,
                        adCopy: "",
                      })
                    }
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-3 py-1.5 rounded border border-slate-200 text-xs text-slate-600"
                >
                  취소
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-slate-900 text-white text-xs font-medium"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  등록 및 즉시 검수 실행
                </button>
              </div>
            </form>
          )}

          {/* 검수 결과 테이블 */}
          {auditSummary.totalCampaigns === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2.5">
              <div className="text-sm font-semibold text-slate-900">
                등록된 캠페인 세팅 데이터가 없습니다
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                업로드한 일별 성과 CSV/Excel에는 캠페인 세팅 정보(랜딩 URL·UTM·상품가·광고 문구)가 포함되지 않으므로 샘플 설정을 섞지 않고 분리했습니다. 상단 버튼으로 캠페인 설정을 직접 입력해 10종 자동 검수를 실행할 수 있습니다.
              </p>
              <button
                onClick={() => setShowAddForm(true)}
                className="sharp-btn-accent"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                신규 캠페인 입력해 즉시 검수
              </button>
            </div>
          ) : filteredIssues.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
              선택한 필터·검색 조건에 해당하는 검수 항목이 없습니다.
            </div>
          ) : (
          <div className="ax-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-xs">
                <thead>
                  <tr className="bg-[#f8faf9] border-b border-[#dee3e2] text-[#737e7b]">
                    <th className="py-2.5 px-3 text-left font-medium w-[86px]">결과</th>
                    <th className="py-2.5 px-3 text-left font-medium w-[210px]">캠페인 / 매체</th>
                    <th className="py-2.5 px-3 text-left font-medium w-[170px]">검수 항목</th>
                    <th className="py-2.5 px-3 text-left font-medium min-w-[260px]">상세 내용</th>
                    <th className="py-2.5 px-3 text-left font-medium min-w-[240px]">수정 가이드</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredIssues.map((issue) => (
                    <tr key={issue.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold text-[11px] ${
                            issue.severity === "error"
                              ? "bg-red-50 text-red-700 border border-red-200"
                              : issue.severity === "warning"
                                ? "bg-amber-50 text-amber-800 border border-amber-200"
                                : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }`}
                        >
                          {issue.severity === "pass" ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          {issue.severity === "error"
                            ? "오류"
                            : issue.severity === "warning"
                              ? "경고"
                              : "통과"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[#121716]">
                          {issue.campaignName}
                        </div>
                        <div className="text-[11px] text-[#737e7b] inline-flex items-center gap-1.5">
                          <span
                            className="w-1.5 h-1.5 rounded-sm"
                            style={{ backgroundColor: getChannelColor(issue.channel) }}
                          />
                          {issue.channel} · {issue.campaignId}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-800">
                          {issue.ruleName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {issue.field}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[#121716] leading-relaxed break-words whitespace-normal">
                        {issue.detail}
                        {issue.note && (
                          <div className="text-[10.5px] text-[#737e7b] mt-1">
                            ※ {issue.note}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[#45504d] leading-relaxed break-words whitespace-normal">
                        {issue.fixSuggestion}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          )}
        </div>
      )}
    </div>
  );
}
