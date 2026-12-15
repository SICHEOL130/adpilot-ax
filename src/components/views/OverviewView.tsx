"use client";

import React, { useMemo } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  BarChart,
} from "recharts";
import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  ArrowRight,
  FileText,
} from "lucide-react";
import { useAdPilot } from "@/context/AdPilotContext";
import {
  aggregateByCampaign,
  aggregateByChannel,
  aggregateByCreative,
  aggregateByDate,
  calculateMetrics,
  computePercentChange,
  evaluatePeriodComparisonCoverage,
  filterRecords,
  formatCompactKRW,
  formatKRW,
  formatNumber,
  shiftDate,
} from "@/lib/metrics";
import {
  CHART_AXIS_PROPS,
  CHART_GRID_PROPS,
  CHART_TOOLTIP_STYLE,
  SHARP_PALETTE,
  getChannelColor,
} from "@/lib/chart-theme";

export function OverviewView() {
  const {
    records,
    filteredRecords,
    activeDateRange,
    dateRangeValidation,
    resetFilters,
    selectedChannels,
    selectedCampaignId,
    setSelectedCampaignId,
    anomalies,
    auditSummary,
    setActiveNav,

  } = useAdPilot();

  // 이전 동일 기간 대비 증감 계산 (요청된 전체 달력 날짜 범위 충족 여부 엄격 검증)
  const {
    curMetrics,
    prevMetrics,
    isPrevComparable,
    incomparableReason,
  } = useMemo(() => {
    if (filteredRecords.length === 0) {
      return {
        curMetrics: calculateMetrics([]),
        prevMetrics: calculateMetrics([]),
        isPrevComparable: false,
        incomparableReason: null as string | null,
      };
    }
    const startMs = Date.parse(activeDateRange.startDate + "T00:00:00Z");
    const endMs = Date.parse(activeDateRange.endDate + "T00:00:00Z");
    const spanDays = Math.max(
      1,
      Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1
    );
    const prevEnd = shiftDate(activeDateRange.startDate, -1);
    const prevStart = shiftDate(prevEnd, -(spanDays - 1));

    const prevRecords = filterRecords(records, {
      startDate: prevStart,
      endDate: prevEnd,
      channels: selectedChannels,
      campaignId: selectedCampaignId,
    });
    const coverage = evaluatePeriodComparisonCoverage({
      currentRecords: filteredRecords,
      previousRecords: prevRecords,
      currentStart: activeDateRange.startDate,
      currentEnd: activeDateRange.endDate,
      previousStart: prevStart,
      previousEnd: prevEnd,
    });
    return {
      curMetrics: calculateMetrics(filteredRecords),
      prevMetrics: calculateMetrics(prevRecords),
      isPrevComparable: coverage.comparable,
      incomparableReason: coverage.reason,
    };
  }, [
    records,
    filteredRecords,
    activeDateRange,
    selectedChannels,
    selectedCampaignId,
  ]);

  const dailySeries = useMemo(
    () =>
      aggregateByDate(filteredRecords).map((d) => ({
        ...d,
        shortDate: d.date.slice(5),
        spendMan: Math.round(d.spend / 10000),
        revenueMan: Math.round(d.revenue / 10000),
      })),
    [filteredRecords]
  );

  const channelSummary = useMemo(
    () => aggregateByChannel(filteredRecords),
    [filteredRecords]
  );

  const campaignSummary = useMemo(
    () => aggregateByCampaign(filteredRecords),
    [filteredRecords]
  );

  const creativeSummary = useMemo(
    () => aggregateByCreative(filteredRecords).slice(0, 6),
    [filteredRecords]
  );

  const allCampaignOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of records) {
      if (!selectedChannels.includes(r.channel)) continue;
      map.set(r.campaignId, `${r.campaignName} (${r.channel})`);
    }
    return Array.from(map.entries());
  }, [records, selectedChannels]);

  const ga4ConvStatus = curMetrics.ga4ConversionsStatus ?? "measured";
  const ga4RevStatus = curMetrics.ga4RevenueStatus ?? "measured";
  const ga4ConvSuffix =
    ga4ConvStatus === "fallback"
      ? " (대체값)"
      : ga4ConvStatus === "mixed"
        ? " (일부 대체)"
        : "";
  const ga4RevSuffix =
    ga4RevStatus === "fallback"
      ? " (대체값)"
      : ga4RevStatus === "mixed"
        ? " (일부 대체)"
        : "";
  const hasAnyGa4Fallback =
    ga4ConvStatus !== "measured" || ga4RevStatus !== "measured";
  const ga4StatusBadgeText =
    ga4ConvStatus === "fallback" && ga4RevStatus === "fallback"
      ? "GA4 전환·매출 미제공 (매체값 대체)"
      : `GA4 전환: ${ga4ConvStatus === "measured" ? "실측" : ga4ConvStatus === "mixed" ? "일부 대체" : "대체값"} · 매출: ${ga4RevStatus === "measured" ? "실측" : ga4RevStatus === "mixed" ? "일부 대체" : "대체값"}`;

  const kpiCards = [
    {
      label: "광고비",
      value: formatCompactKRW(curMetrics.spend),
      sub: formatKRW(curMetrics.spend),
      delta: isPrevComparable
        ? computePercentChange(curMetrics.spend, prevMetrics.spend)
        : null,
      invertGood: true,
    },
    {
      label: "광고 매출",
      value: formatCompactKRW(curMetrics.revenue),
      sub: `GA4 매출 ${formatCompactKRW(curMetrics.ga4Revenue)}${ga4RevSuffix}`,
      delta: isPrevComparable
        ? computePercentChange(curMetrics.revenue, prevMetrics.revenue)
        : null,
      invertGood: false,
    },
    {
      label: "ROAS",
      value: curMetrics.roas !== null ? `${curMetrics.roas}%` : "—",
      sub: `목표 ${curMetrics.targetRoas}%`,
      delta: isPrevComparable
        ? computePercentChange(curMetrics.roas, prevMetrics.roas)
        : null,
      invertGood: false,
    },
    {
      label: "CPA",
      value: formatKRW(curMetrics.cpa),
      sub: `목표 ${formatKRW(curMetrics.targetCpa)}`,
      delta: isPrevComparable
        ? computePercentChange(curMetrics.cpa, prevMetrics.cpa)
        : null,
      invertGood: true,
    },
    {
      label: "전환 수",
      value: `${formatNumber(curMetrics.conversions)}건`,
      sub: `CVR ${curMetrics.cvr ?? "—"}% · GA4 ${formatNumber(curMetrics.ga4Conversions)}건${ga4ConvSuffix}`,
      delta: isPrevComparable
        ? computePercentChange(curMetrics.conversions, prevMetrics.conversions)
        : null,
      invertGood: false,
    },
    {
      label: "클릭 수",
      value: `${formatNumber(curMetrics.clicks)}회`,
      sub: `CTR ${curMetrics.ctr ?? "—"}% · CPC ${formatKRW(curMetrics.cpc)}`,
      delta: isPrevComparable
        ? computePercentChange(curMetrics.clicks, prevMetrics.clicks)
        : null,
      invertGood: false,
    },
  ];

  const openCritical = anomalies.filter(
    (a) => a.status === "open" && a.severity === "critical"
  );

  // 전환 퍼널 비율
  const funnelSteps = [
    {
      stage: "노출 (Impressions)",
      value: curMetrics.impressions,
      rate: "100%",
      widthPct: 100,
    },
    {
      stage: "클릭 (Clicks)",
      value: curMetrics.clicks,
      rate: `CTR ${curMetrics.ctr ?? 0}%`,
      widthPct: Math.min(100, Math.max(18, (curMetrics.ctr ?? 0) * 14)),
    },
    {
      stage: "매체 전환 (Ad Conv.)",
      value: curMetrics.conversions,
      rate: `CVR ${curMetrics.cvr ?? 0}%`,
      widthPct: Math.min(100, Math.max(10, (curMetrics.cvr ?? 0) * 7)),
    },
    {
      stage:
        ga4ConvStatus === "fallback"
          ? "GA4 전환 (매체값 대체)"
          : ga4ConvStatus === "mixed"
            ? "GA4 전환 (일부 대체)"
            : "GA4 확인 전환",
      value: curMetrics.ga4Conversions,
      rate:
        ga4ConvStatus === "fallback"
          ? "괴리 N/A (미측정)"
          : curMetrics.ga4DiscrepancyPct !== null
            ? `${ga4ConvStatus === "mixed" ? "실측 기준 " : ""}괴리 ${curMetrics.ga4DiscrepancyPct > 0 ? "+" : ""}${curMetrics.ga4DiscrepancyPct}%`
            : "괴리 N/A",
      widthPct: Math.min(100, Math.max(10, (curMetrics.cvr ?? 0) * 6.8)),
    },
  ];

  const roasAchievement =
    curMetrics.roas !== null && curMetrics.targetRoas > 0
      ? Math.round((curMetrics.roas / curMetrics.targetRoas) * 100)
      : 0;

  const [efficiency, setEfficiency] = React.useState(false);
  const shares = channelSummary.map((c) =>
    curMetrics.spend ? (100 * c.spend) / curMetrics.spend : 0
  );
  if (filteredRecords.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-3">
        <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-slate-100 text-slate-500">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <h2 className="text-sm font-semibold text-slate-900">
          선택한 필터 조건에 해당하는 광고 데이터가 없습니다
        </h2>
        <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
          {dateRangeValidation.error ??
            `현재 선택된 기간(${activeDateRange.startDate} ~ ${activeDateRange.endDate}), 매체 또는 캠페인 조합에 일치하는 레코드가 0건입니다. (보유 기간: ${dateRangeValidation.dataMinDate} ~ ${dateRangeValidation.dataMaxDate})`}
        </p>
        <button
          onClick={resetFilters}
          className="px-3.5 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
        >
          필터 초기화
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!isPrevComparable && incomparableReason && (
        <div className="bg-[#fdf8ee] border border-[#ebd7ad] rounded-[6px] px-4 py-2 text-xs text-[#8f570b]">
          <strong>전기 대비 증감률 N/A:</strong> {incomparableReason}
        </div>
      )}
      <div className="summary-line">
        <select aria-label="캠페인" value={selectedCampaignId} onChange={e=>setSelectedCampaignId(e.target.value)}>
          <option value="ALL">전체 캠페인 ({allCampaignOptions.length})</option>
          {allCampaignOptions.map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
        {(openCritical.length>0 || auditSummary.errorCount>0) &&
          <div className="flex flex-wrap gap-3 items-center">
            <button onClick={()=>setActiveNav("diagnostics")} className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-red-500 rounded-full"/>긴급 이상 {openCritical.length}건 · 설정 오류 {auditSummary.errorCount}건
            </button>
            <button onClick={()=>setActiveNav("agent")} className="flex items-center gap-1 font-semibold">원인 분석 <ArrowRight size={14}/></button>
          </div>}
      </div>
      <div className="figures">
        {kpiCards.slice(0,4).map((card,i)=>{
          const delta=card.delta;
          const v=dailySeries.map(d=>[d.spend,d.revenue,d.roas,d.cpa][i]);
          const vals=v.filter((x):x is number=>x!=null);
          const low=Math.min(...vals), span=Math.max(...vals)-low;
          const path=v.map((x,j)=>x==null?"":(v[j-1]==null?"M":"L")+100*j/Math.max(1,v.length-1)+" "+(span?31-28*(x-low)/span:17)).join(" ");
          return <div key={card.label}>
            <div className="flex items-center gap-2">{card.label}
              {delta!==null ? (
                <span title="직전 동일 기간 대비" style={{color:delta===0?"inherit":(delta>0)!==card.invertGood?"#007957":"#c34032"}}>
                  {delta>0?"↗ ":delta<0?"↘ ":""}{Math.abs(delta)}%
                </span>
              ) : (
                <span title={incomparableReason ?? "전기 비교 불가"} style={{color:"#737e7b"}}>
                  N/A
                </span>
              )}
            </div>
            <strong>{card.value}</strong>
            <small>{card.sub}</small>
            {vals.length>1 && <svg aria-hidden viewBox="0 0 100 34"><path d={path} stroke="#079774" strokeWidth="1.6" fill="none" strokeLinejoin="round"/></svg>}
          </div>
        })}
      </div>
      <div className="analysis-grid">
        <section className="plot">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2>일별 성과</h2>
            <div className="period">
              <button aria-pressed={!efficiency} onClick={()=>setEfficiency(false)}>광고비 · 매출</button>
              <button aria-pressed={efficiency} onClick={()=>setEfficiency(true)}>ROAS · CPA</button>
            </div>
          </div>
          <div className="keys">
            <i style={{ background: SHARP_PALETTE.dataPrimary }} />
            {efficiency ? "ROAS (%)" : "매출 (만원)"}
            <i
              style={{
                background: efficiency
                  ? SHARP_PALETTE.secondarySeries
                  : SHARP_PALETTE.baseline,
              }}
            />
            {efficiency ? "CPA (원)" : "광고비 (만원)"}
          </div>
          <div className="h-[235px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={dailySeries}
                margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
              >
                <defs>
                  <linearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor={SHARP_PALETTE.dataPrimary}
                      stopOpacity=".22"
                    />
                    <stop
                      offset="100%"
                      stopColor={SHARP_PALETTE.dataPrimary}
                      stopOpacity=".01"
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid {...CHART_GRID_PROPS} />
                <XAxis
                  {...CHART_AXIS_PROPS}
                  dataKey="shortDate"
                  minTickGap={28}
                  tickMargin={10}
                />
                <YAxis
                  {...CHART_AXIS_PROPS}
                  width={44}
                  tickFormatter={(v) => v.toLocaleString()}
                />
                {efficiency && (
                  <YAxis
                    {...CHART_AXIS_PROPS}
                    yAxisId="cost"
                    width={54}
                    orientation="right"
                    tickFormatter={(v) => v.toLocaleString()}
                  />
                )}
                <Tooltip
                  cursor={{ stroke: "#99aba7" }}
                  contentStyle={CHART_TOOLTIP_STYLE}
                />
                {!efficiency && (
                  <Bar
                    dataKey="spendMan"
                    name="광고비 (만원)"
                    fill={SHARP_PALETTE.baseline}
                    maxBarSize={16}
                    radius={[2, 2, 0, 0]}
                    animationDuration={220}
                  />
                )}
                <Area
                  dataKey={efficiency ? "roas" : "revenueMan"}
                  name={efficiency ? "ROAS (%)" : "매출 (만원)"}
                  stroke={SHARP_PALETTE.dataPrimary}
                  strokeWidth={2.2}
                  fill="url(#wash)"
                  dot={dailySeries.length === 1}
                  animationDuration={220}
                />
                {efficiency && (
                  <Line
                    yAxisId="cost"
                    dataKey="cpa"
                    name="CPA (원)"
                    stroke={SHARP_PALETTE.secondarySeries}
                    strokeWidth={2}
                    dot={dailySeries.length === 1}
                    animationDuration={220}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="mix">
          <h2>매체별 광고비</h2>
          <div className="spend-ring">
            <svg viewBox="0 0 120 120" aria-hidden>
              <circle
                cx="60"
                cy="60"
                r="50"
                fill="none"
                stroke="#f1f3f2"
                strokeWidth="17"
              />
              {shares.map((pct, i) => (
                <circle
                  key={channelSummary[i]?.channel ?? i}
                  cx="60"
                  cy="60"
                  r="50"
                  pathLength="100"
                  stroke={getChannelColor(channelSummary[i]?.channel ?? "")}
                  strokeWidth="17"
                  fill="none"
                  strokeDasharray={
                    Math.max(0, pct - (pct === 100 ? 0 : Math.min(0.55, pct * 0.2))) +
                    " 100"
                  }
                  strokeDashoffset={-shares.slice(0, i).reduce((a, b) => a + b, 0)}
                />
              ))}
            </svg>
            <span>
              총 광고비<strong>{formatCompactKRW(curMetrics.spend)}</strong>
            </span>
          </div>
          {channelSummary.map((c, i) => (
            <div className="mix-line" key={c.channel}>
              <i style={{ background: getChannelColor(c.channel) }} />
              {c.channel}
              <span className="ml-auto text-[#67716e]">
                {formatCompactKRW(c.spend)}
              </span>
              <b>{shares[i].toFixed(1)}%</b>
            </div>
          ))}
        </section>
      </div>
      <div className="ax-card">
        <div className="grid grid-cols-2 gap-4 p-4 text-xs">
          {kpiCards.slice(4).map(c=><div key={c.label}>{c.label} <strong>{c.value}</strong> <span className="text-slate-500">{c.sub}{c.delta!==null && " · "+(c.delta>0?"+":"")+c.delta+"%"}</span></div>)}
        </div>
        {/* 보조 지표 단일 행 스트립 */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50/70 border-t border-slate-200/80 px-5 py-3 text-xs">
          <div>
            <div className="text-[11px] text-slate-500">노출 수</div>
            <div className="text-sm font-semibold text-slate-900 mt-0.5 tabular-nums">
              {formatNumber(curMetrics.impressions)}회
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">평균 CPM</div>
            <div className="text-sm font-semibold text-slate-900 mt-0.5 tabular-nums">
              {formatKRW(curMetrics.cpm)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">예산 소진율</div>
          <div className="text-sm font-semibold text-slate-900 mt-0.5 tabular-nums">
            {curMetrics.budgetUtilizationPct ?? "—"}%{" "}
            <span className="text-slate-400 font-normal">
              (예산 {formatCompactKRW(curMetrics.budgetTotal)})
            </span>
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">목표 ROAS 달성률</div>
          <div
            className={`text-sm font-semibold mt-0.5 tabular-nums ${
              roasAchievement >= 95 ? "text-emerald-700" : "text-amber-700"
            }`}
          >
            {roasAchievement}%{" "}
            <span className="text-slate-400 font-normal">
              (실적 {curMetrics.roas ?? "—"}% / 목표 {curMetrics.targetRoas}%)
            </span>
          </div>
        </div>
        </div>
      </div>

      {/* 매체별 비교 + 전환 퍼널 + 목표 대비 실적 */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 ax-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#121716]">
                매체별 광고 성과 비교
              </h2>
              <p className="text-xs text-[#64706d]">
                매체별 광고비 비중, ROAS, CPA 및 GA4 전환 괴리율
              </p>
            </div>
            {hasAnyGa4Fallback && (
              <span className="px-2 py-0.5 rounded text-[10.5px] font-medium bg-[#fdf8ee] border border-[#ebd7ad] text-[#8f570b]">
                {ga4StatusBadgeText}
              </span>
            )}
          </div>
          <div className="h-44 mb-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={channelSummary}>
                <CartesianGrid {...CHART_GRID_PROPS} />
                <XAxis {...CHART_AXIS_PROPS} dataKey="channel" />
                <YAxis {...CHART_AXIS_PROPS} unit="%" />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="roas"
                  name="실제 ROAS (%)"
                  fill={SHARP_PALETTE.dataPrimary}
                  radius={[3, 3, 0, 0]}
                  barSize={24}
                  animationDuration={220}
                />
                <Bar
                  dataKey="targetRoas"
                  name="목표 ROAS (%)"
                  fill={SHARP_PALETTE.baseline}
                  radius={[3, 3, 0, 0]}
                  barSize={24}
                  animationDuration={220}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-y border-[#dee3e2] bg-[#f5f7f6] text-[#5a6562]">
                  <th className="py-2 px-2 text-left font-medium">매체</th>
                  <th className="py-2 px-2 text-right font-medium">광고비</th>
                  <th className="py-2 px-2 text-right font-medium">매출</th>
                  <th className="py-2 px-2 text-right font-medium">ROAS</th>
                  <th className="py-2 px-2 text-right font-medium">CPA</th>
                  <th className="py-2 px-2 text-right font-medium">CTR</th>
                  <th className="py-2 px-2 text-right font-medium">GA4 괴리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef1f0] tabular-nums">
                {channelSummary.map((c) => (
                  <tr key={c.channel} className="hover:bg-[#f7f9f8]">
                    <td className="py-2 px-2 font-medium text-[#121716]">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-sm shrink-0"
                          style={{ backgroundColor: getChannelColor(c.channel) }}
                        />
                        {c.channel}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right">
                      {formatCompactKRW(c.spend)}
                    </td>
                    <td className="py-2 px-2 text-right">
                      {formatCompactKRW(c.revenue)}
                    </td>
                    <td className="py-2 px-2 text-right font-semibold text-[#007e60]">
                      {c.roas ?? "—"}%
                    </td>
                    <td className="py-2 px-2 text-right">{formatKRW(c.cpa)}</td>
                    <td className="py-2 px-2 text-right">{c.ctr ?? "—"}%</td>
                    <td
                      className={`py-2 px-2 text-right font-medium ${
                        c.ga4ConversionsStatus === "fallback"
                          ? "text-[#8f570b]"
                          : Math.abs(c.ga4DiscrepancyPct ?? 0) >= 15
                            ? "text-[#d94126]"
                            : "text-[#5a6562]"
                      }`}
                    >
                      {c.ga4ConversionsStatus === "fallback"
                        ? "N/A (대체값)"
                        : c.ga4DiscrepancyPct !== null
                          ? `${c.ga4DiscrepancyPct > 0 ? "+" : ""}${c.ga4DiscrepancyPct}%${c.ga4ConversionsStatus === "mixed" ? " (일부)" : ""}`
                          : "N/A"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 전환 퍼널 + 빠른 실행 */}
        <div className="ax-card p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#121716]">
              광고 전환 퍼널 (Funnel)
            </h2>
            <p className="text-xs text-[#64706d] mt-0.5">
              노출 → 클릭 → 매체 전환 → GA4 확인 전환
              {ga4ConvStatus === "fallback"
                ? " (GA4 전환 대체값)"
                : ga4ConvStatus === "mixed"
                  ? " (GA4 전환 일부 대체)"
                  : ""}
            </p>

            <div className="mt-4 space-y-3">
              {funnelSteps.map((step, i) => (
                <div key={step.stage}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-[#3b4542]">
                      {i + 1}. {step.stage}
                    </span>
                    <span className="tabular-nums text-[#121716] font-semibold">
                      {formatNumber(step.value)}{" "}
                      <span className="text-[#77837f] font-normal">
                        ({step.rate})
                      </span>
                    </span>
                  </div>
                  <div className="w-full bg-[#eef2f0] h-2 rounded-sm overflow-hidden">
                    <div
                      className="h-full rounded-sm transition-all duration-300"
                      style={{
                        width: `${step.widthPct}%`,
                        backgroundColor:
                          i === 0
                            ? "#121716"
                            : i === 1
                              ? "#007E60"
                              : i === 2
                                ? "#4FA68E"
                                : "#9CD93B",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[#dee3e2] space-y-2">
            <div className="ax-index-label">QUICK ACTIONS</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setActiveNav("reports")}
                className="sharp-btn-secondary py-2"
              >
                <FileText className="w-3.5 h-3.5 text-[#007e60]" />
                리포트 생성
              </button>
              <button
                onClick={() => setActiveNav("diagnostics")}
                className="sharp-btn-secondary py-2"
              >
                <ShieldAlert className="w-3.5 h-3.5 text-[#d94126]" />
                세팅 검수
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 하단 2단: 캠페인별 성과 순위 + 광고 소재별 성과 */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="ax-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#121716]">
              캠페인별 성과 순위 (ROAS 기준)
            </h2>
            <button
              onClick={() => setActiveNav("campaigns")}
              className="text-xs text-[#007e60] hover:underline font-semibold"
            >
              상세 · 예산 시뮬레이터 →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-y border-[#dee3e2] bg-[#f5f7f6] text-[#5a6562]">
                  <th className="py-2 px-2 text-left font-medium">캠페인</th>
                  <th className="py-2 px-2 text-right font-medium">광고비</th>
                  <th className="py-2 px-2 text-right font-medium">ROAS</th>
                  <th className="py-2 px-2 text-right font-medium">목표대비</th>
                  <th className="py-2 px-2 text-right font-medium">CPA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef1f0] tabular-nums">
                {campaignSummary.slice(0, 7).map((c) => {
                  const meetsTarget = (c.roas ?? 0) >= c.targetRoas * 0.9;
                  return (
                    <tr key={c.campaignId} className="hover:bg-[#f7f9f8]">
                      <td className="py-2 px-2">
                        <div className="font-medium text-[#121716] truncate max-w-[200px]">
                          {c.campaignName}
                        </div>
                        <div className="text-[11px] text-[#737e7b] inline-flex items-center gap-1.5">
                          <span
                            className="w-1.5 h-1.5 rounded-sm"
                            style={{ backgroundColor: getChannelColor(c.channel) }}
                          />
                          {c.channel}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right">
                        {formatCompactKRW(c.spend)}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold text-[#121716]">
                        {c.roas ?? "—"}%
                      </td>
                      <td className="py-2 px-2 text-right">
                        <span
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium ${
                            meetsTarget
                              ? "bg-[#ecf6f3] text-[#007e60]"
                              : "bg-[#fdf3f2] text-[#d94126]"
                          }`}
                        >
                          {meetsTarget ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          {meetsTarget ? "정상" : "미달"}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-right">
                        {formatKRW(c.cpa)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="ax-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#121716]">
              광고 소재별 성과 (매출 상위 6종)
            </h2>
            <button
              onClick={() => setActiveNav("creative")}
              className="text-xs text-[#007e60] hover:underline font-semibold"
            >
              소재 생성 · 검수 →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-y border-[#dee3e2] bg-[#f5f7f6] text-[#5a6562]">
                  <th className="py-2 px-2 text-left font-medium">소재명</th>
                  <th className="py-2 px-2 text-left font-medium">형식</th>
                  <th className="py-2 px-2 text-right font-medium">CTR</th>
                  <th className="py-2 px-2 text-right font-medium">전환</th>
                  <th className="py-2 px-2 text-right font-medium">ROAS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef1f0] tabular-nums">
                {creativeSummary.map((cr) => (
                  <tr key={cr.creativeId} className="hover:bg-[#f7f9f8]">
                    <td className="py-2 px-2">
                      <div className="font-medium text-[#121716] truncate max-w-[190px]">
                        {cr.creativeName}
                      </div>
                      <div className="text-[11px] text-[#737e7b] inline-flex items-center gap-1.5">
                        <span
                          className="w-1.5 h-1.5 rounded-sm"
                          style={{ backgroundColor: getChannelColor(cr.channel) }}
                        />
                        {cr.channel}
                      </div>
                    </td>
                    <td className="py-2 px-2">
                      <span className="px-1.5 py-0.5 rounded bg-[#f2f4f3] text-[#4b5653] text-[11px]">
                        {cr.creativeFormat}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right">{cr.ctr ?? "—"}%</td>
                    <td className="py-2 px-2 text-right">
                      {formatNumber(cr.conversions)}건
                    </td>
                    <td className="py-2 px-2 text-right font-semibold text-[#007e60]">
                      {cr.roas ?? "—"}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
