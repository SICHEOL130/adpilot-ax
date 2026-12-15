"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Sliders,
  Search,
  Sparkles,
  RotateCcw,
  ArrowUpDown,
  Info,
} from "lucide-react";
import { useAdPilot } from "@/context/AdPilotContext";
import {
  aggregateByCampaign,
  formatCompactKRW,
  formatKRW,
  formatNumber,
} from "@/lib/metrics";
import { analyzeSearchTerms } from "@/lib/keyword-optimizer";
import {
  createDefaultBudgetInputs,
  optimizeBudgetProposal,
  simulateBudgetAllocation,
} from "@/lib/budget-simulator";
import { BudgetAllocationInput } from "@/lib/types";
import { getChannelColor } from "@/lib/chart-theme";

type TabId = "performance" | "keywords" | "simulator";

export function CampaignsView() {
  const {
    filteredRecords,
    searchTerms,
    dataSourceMode,
    createReportNow,
    setActiveNav,
    dateRangeValidation,
    resetFilters,
  } = useAdPilot();
  const [tab, setTab] = useState<TabId>("performance");
  const [sortField, setSortField] = useState<"roas" | "spend" | "cpa" | "conversions">("spend");
  const [sortAsc, setSortAsc] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const campaigns = useMemo(() => {
    const list = aggregateByCampaign(filteredRecords);
    const q = searchQuery.trim().toLowerCase();
    const matched = q
      ? list.filter(
          (c) =>
            c.campaignName.toLowerCase().includes(q) ||
            c.channel.toLowerCase().includes(q) ||
            c.campaignId.toLowerCase().includes(q)
        )
      : list;
    return [...matched].sort((a, b) => {
      const av = a[sortField] ?? -1;
      const bv = b[sortField] ?? -1;
      return sortAsc ? av - bv : bv - av;
    });
  }, [filteredRecords, sortField, sortAsc, searchQuery]);

  const keywordRecs = useMemo(
    () => analyzeSearchTerms(searchTerms),
    [searchTerms]
  );

  // 예산 시뮬레이터 상태
  const defaultAllocations = useMemo(
    () => createDefaultBudgetInputs(filteredRecords),
    [filteredRecords]
  );
  const [allocations, setAllocations] =
    useState<BudgetAllocationInput[]>(defaultAllocations);
  const [extraBudgetAdd, setExtraBudgetAdd] = useState<number>(1000000);

  useEffect(() => {
    setAllocations(defaultAllocations);
  }, [defaultAllocations]);

  const simResult = useMemo(
    () => simulateBudgetAllocation(filteredRecords, allocations),
    [filteredRecords, allocations]
  );

  const handleSort = (field: typeof sortField) => {
    if (sortField === field) setSortAsc(!sortAsc);
    else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const applyAiOptimize = (deltaBudget: number) => {
    const baseTotal = defaultAllocations.reduce(
      (acc, a) => acc + a.currentBudget,
      0
    );
    const proposed = optimizeBudgetProposal(
      filteredRecords,
      Math.max(100000, baseTotal + deltaBudget)
    );
    setAllocations(proposed);
  };

  return (
    <div className="space-y-4">
      {/* 서브 탭 (Formation 세그먼트 필) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="ax-segment-group">
          <button
            onClick={() => setTab("performance")}
            className={`ax-segment-btn ${
              tab === "performance" ? "ax-segment-btn-active" : ""
            }`}
          >
            캠페인 성과 분석 ({campaigns.length})
          </button>
          <button
            onClick={() => setTab("keywords")}
            className={`ax-segment-btn ${
              tab === "keywords" ? "ax-segment-btn-active" : ""
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            검색어 분석 · 키워드 추천 ({keywordRecs.length})
          </button>
          <button
            onClick={() => setTab("simulator")}
            className={`ax-segment-btn ${
              tab === "simulator" ? "ax-segment-btn-active" : ""
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            예산 최적화 시뮬레이터
          </button>
        </div>
      </div>

      {/* 탭 1: 캠페인 성과 */}
      {tab === "performance" && filteredRecords.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2.5">
          <div className="text-sm font-semibold text-slate-900">
            선택한 조건에 해당하는 캠페인 데이터가 없습니다
          </div>
          <p className="text-xs text-slate-500">
            {dateRangeValidation.error ??
              `현재 보유 기간(${dateRangeValidation.dataMinDate} ~ ${dateRangeValidation.dataMaxDate}) 내 날짜와 매체를 선택해 주세요.`}
          </p>
          <button
            onClick={resetFilters}
            className="px-3.5 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
          >
            필터 초기화
          </button>
        </div>
      )}

      {tab === "performance" && filteredRecords.length > 0 && (
        <div className="ax-card overflow-hidden">
          <div className="px-4 py-3 border-b border-[#dee3e2] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#121716]">
                전체 캠페인 성과 테이블
              </h2>
              <p className="text-xs text-[#737e7b]">
                열 제목 클릭으로 정렬 가능 · 매체별 고유 색상 적용 · 캠페인별 상세 리포트 즉시 생성
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#737e7b] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="캠페인명·매체·ID 검색..."
                className="sharp-input w-full pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
          </div>
          {campaigns.length === 0 ? (
            <div className="p-8 text-center space-y-2 text-xs text-slate-500">
              <div>&apos;{searchQuery}&apos;에 일치하는 캠페인이 없습니다.</div>
              <button
                onClick={() => setSearchQuery("")}
                className="px-3 py-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                검색어 초기화
              </button>
            </div>
          ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-3 text-left font-medium">캠페인 / 매체</th>
                  <th className="py-2.5 px-3 text-right font-medium">
                    <button
                      onClick={() => handleSort("spend")}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      광고비 <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right font-medium">매출</th>
                  <th className="py-2.5 px-3 text-right font-medium">
                    <button
                      onClick={() => handleSort("roas")}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      ROAS <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right font-medium">
                    <button
                      onClick={() => handleSort("cpa")}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      CPA <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right font-medium">CTR</th>
                  <th className="py-2.5 px-3 text-right font-medium">CVR</th>
                  <th className="py-2.5 px-3 text-right font-medium">
                    <button
                      onClick={() => handleSort("conversions")}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      전환 (GA4) <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right font-medium">소진율</th>
                  <th className="py-2.5 px-3 text-center font-medium">리포트</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {campaigns.map((c) => (
                  <tr key={c.campaignId} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#121716]">
                        {c.campaignName}
                      </div>
                      <div className="text-[11px] text-[#737e7b] inline-flex items-center gap-1.5">
                        <span
                          className="w-1.5 h-1.5 rounded-sm"
                          style={{ backgroundColor: getChannelColor(c.channel) }}
                        />
                        {c.channel} · {c.campaignId}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {formatCompactKRW(c.spend)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {formatCompactKRW(c.revenue)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-semibold ${
                        (c.roas ?? 0) >= c.targetRoas
                          ? "text-[#007e60]"
                          : (c.roas ?? 0) < c.targetRoas * 0.75
                            ? "text-[#d94126]"
                            : "text-[#121716]"
                      }`}
                    >
                      {c.roas ?? "—"}%
                      <div className="text-[10px] font-normal text-[#737e7b]">
                        목표 {c.targetRoas}%
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {formatKRW(c.cpa)}
                    </td>
                    <td className="py-2.5 px-3 text-right">{c.ctr ?? "—"}%</td>
                    <td className="py-2.5 px-3 text-right">{c.cvr ?? "—"}%</td>
                    <td className="py-2.5 px-3 text-right">
                      {formatNumber(c.conversions)}건
                      <div className="text-[10px] text-[#737e7b]">
                        GA4 {formatNumber(c.ga4Conversions)}건
                        {c.ga4ConversionsStatus === "fallback"
                          ? " (대체)"
                          : c.ga4ConversionsStatus === "mixed"
                            ? " (일부 대체)"
                            : ""}
                      </div>
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-medium ${
                        (c.budgetUtilizationPct ?? 0) > 110
                          ? "text-red-600"
                          : "text-slate-700"
                      }`}
                    >
                      {c.budgetUtilizationPct ?? "—"}%
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        onClick={() => {
                          createReportNow("campaign", c.campaignId);
                          setActiveNav("reports");
                        }}
                        className="px-2 py-1 rounded border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        상세 생성
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}

      {/* 탭 2: 검색어 분석 및 신규·제외 키워드 추천 */}
      {tab === "keywords" && (
        <div className="space-y-4">
          <div className="bg-[#f4f8f6] border border-[#cde0d8] rounded-[6px] p-3.5 text-xs text-[#121716]">
            <strong className="text-[#007e60]">검색어 보고서 자동 분석:</strong>{" "}
            네이버 검색광고·Google Ads 검색어 리포트에서 고효율 검색어(전환 ≥ 10 &amp; ROAS ≥ 400%)는{" "}
            <strong>신규 정확일치(Exact) 확장 후보</strong>로, 고비용 무전환 검색어는{" "}
            <strong>제외(Negative) 키워드 후보</strong>로 자동 분류합니다.
          </div>

          {keywordRecs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2">
              <div className="text-sm font-semibold text-slate-900">
                표시할 검색어 보고서 데이터가 없습니다
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                업로드한 일별 성과 CSV/Excel에는 별도의 검색어 리포트가 포함되어 있지 않아 샘플 검색어를 섞지 않고 비워 두었습니다. Data Sources에서 DEMO 데이터로 복원하면 검색어 추천 기능을 체험할 수 있습니다.
              </p>
            </div>
          ) : (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-3 text-left font-medium">추천 액션</th>
                    <th className="py-2.5 px-3 text-left font-medium">검색어</th>
                    <th className="py-2.5 px-3 text-left font-medium">매체 / 캠페인</th>
                    <th className="py-2.5 px-3 text-right font-medium">광고비</th>
                    <th className="py-2.5 px-3 text-right font-medium">클릭</th>
                    <th className="py-2.5 px-3 text-right font-medium">전환</th>
                    <th className="py-2.5 px-3 text-right font-medium">ROAS</th>
                    <th className="py-2.5 px-3 text-left font-medium">추천 근거</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {keywordRecs.map((k) => (
                    <tr key={k.searchTerm} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                            k.action === "EXCLUDE_NEGATIVE"
                              ? "bg-red-50 text-red-700 border border-red-200"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }`}
                        >
                          {k.action === "EXCLUDE_NEGATIVE"
                            ? "제외 키워드 등록"
                            : "신규 Exact 확장"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {k.searchTerm}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="text-slate-700">{k.channel}</div>
                        <div className="text-[11px] text-slate-400">
                          {k.campaignName}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {formatKRW(k.spend)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {formatNumber(k.clicks)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {formatNumber(k.conversions)}건
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold">
                        {k.roas ?? 0}%
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-xs">
                        {k.reason}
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

      {/* 탭 3: 광고 예산 최적화 시뮬레이터 */}
      {tab === "simulator" && filteredRecords.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2.5">
          <div className="text-sm font-semibold text-slate-900">
            예산 시뮬레이션을 수행할 성과 데이터가 없습니다
          </div>
          <p className="text-xs text-slate-500">
            {dateRangeValidation.error ??
              `현재 보유 기간(${dateRangeValidation.dataMinDate} ~ ${dateRangeValidation.dataMaxDate}) 내 날짜와 매체를 선택해 주세요.`}
          </p>
          <button
            onClick={resetFilters}
            className="px-3.5 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
          >
            필터 초기화
          </button>
        </div>
      )}

      {tab === "simulator" && filteredRecords.length > 0 && (
        <div className="space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <div>
              <strong>단순 시뮬레이션 고지:</strong> {simResult.isSimulationNotice}
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {/* 좌측: 매체별 예산 슬라이더 */}
            <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    매체별 예산 배분 조정
                  </h2>
                  <p className="text-xs text-slate-500">
                    슬라이더를 움직이거나 AI 예산 추천 버튼을 눌러 예상 성과를 비교하세요
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={extraBudgetAdd}
                    onChange={(e) => setExtraBudgetAdd(Number(e.target.value))}
                    className="text-xs border border-slate-200 rounded-md px-2 py-1.5 bg-white"
                  >
                    <option value={0}>동일 예산 재배분 (+₩0)</option>
                    <option value={1000000}>예산 +100만 원 추가</option>
                    <option value={3000000}>예산 +300만 원 추가</option>
                    <option value={5000000}>예산 +500만 원 추가</option>
                  </select>
                  <button
                    onClick={() => applyAiOptimize(extraBudgetAdd)}
                    className="sharp-btn-primary"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#bef759]" />
                    AI 최적 배분 적용
                  </button>
                  <button
                    onClick={() => setAllocations(defaultAllocations)}
                    className="sharp-btn-secondary"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    초기화
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {allocations.map((alloc, idx) => {
                  const chRes = simResult.channels.find(
                    (c) => c.channel === alloc.channel
                  );
                  return (
                    <div
                      key={alloc.channel}
                      className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2] space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#121716] inline-flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-sm"
                            style={{ backgroundColor: getChannelColor(alloc.channel) }}
                          />
                          {alloc.channel}
                        </span>
                        <div className="tabular-nums text-[#45504d]">
                          기존 {formatCompactKRW(alloc.currentBudget)} →{" "}
                          <strong className="text-[#007e60]">
                            {formatCompactKRW(alloc.proposedBudget)}
                          </strong>{" "}
                          <span className="text-[11px] text-[#737e7b]">
                            ({chRes && chRes.budgetDeltaPct >= 0 ? "+" : ""}
                            {chRes?.budgetDeltaPct ?? 0}%)
                          </span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={alloc.minBudget}
                        max={alloc.maxBudget}
                        step={50000}
                        value={alloc.proposedBudget}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setAllocations((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, proposedBudget: val }
                                : item
                            )
                          );
                        }}
                        className="w-full accent-[#007e60]"
                      />
                      <div className="flex justify-between text-[11px] text-[#737e7b] tabular-nums">
                        <span>
                          제약 하한: {formatCompactKRW(alloc.minBudget)}
                        </span>
                        <span>
                          예상 전환: {formatNumber(chRes?.projectedConversions ?? 0)}건
                          (ROAS {chRes?.projectedRoas ?? "—"}%)
                        </span>
                        <span>
                          제약 상한: {formatCompactKRW(alloc.maxBudget)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 우측: 시뮬레이션 결과 요약 */}
            <div className="ax-card p-4 space-y-4">
              <h2 className="text-sm font-semibold text-[#121716]">
                예상 성과 비교 (기존 vs 조정안)
              </h2>

              <div className="space-y-3 text-xs tabular-nums">
                <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
                  <div className="text-[#737e7b]">총 예산</div>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-[#737e7b] line-through">
                      {formatCompactKRW(simResult.totalCurrentBudget)}
                    </span>
                    <span className="text-base font-bold text-[#121716]">
                      {formatCompactKRW(simResult.totalProposedBudget)}
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
                  <div className="text-[#737e7b]">예상 전환 수</div>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-[#737e7b]">
                      기존 {formatNumber(simResult.totalBaselineConversions)}건
                    </span>
                    <span className="text-base font-bold text-[#007e60]">
                      {formatNumber(simResult.totalProjectedConversions)}건
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
                  <div className="text-[#737e7b]">예상 매출</div>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-[#737e7b]">
                      기존 {formatCompactKRW(simResult.totalBaselineRevenue)}
                    </span>
                    <span className="text-base font-bold text-[#007e60]">
                      {formatCompactKRW(simResult.totalProjectedRevenue)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
                    <div className="text-[#737e7b]">예상 ROAS</div>
                    <div className="text-sm font-bold text-[#121716] mt-1">
                      {simResult.projectedRoas ?? "—"}%
                    </div>
                    <div className="text-[11px] text-[#737e7b]">
                      기존 {simResult.baselineRoas ?? "—"}%
                    </div>
                  </div>
                  <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
                    <div className="text-[#737e7b]">예상 CPA</div>
                    <div className="text-sm font-bold text-[#121716] mt-1">
                      {formatKRW(simResult.projectedCpa)}
                    </div>
                    <div className="text-[11px] text-[#737e7b]">
                      기존 {formatKRW(simResult.baselineCpa)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-[6px] bg-[#f4f8f6] border border-[#cde0d8] text-xs text-[#121716] leading-relaxed">
                <div className="font-semibold text-[#007e60] mb-1">분석 요약</div>
                {simResult.aiRecommendationSummary}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
