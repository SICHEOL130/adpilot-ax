"use client";

import React, { useState } from "react";
import { Download, Printer, Plus } from "lucide-react";
import { useAdPilot } from "@/context/AdPilotContext";
import { GeneratedReport, ReportType } from "@/lib/types";
import { renderReportToHtml } from "@/lib/report-generator";
import { formatKRW, formatNumber } from "@/lib/metrics";
import { getChannelColor } from "@/lib/chart-theme";

const REPORT_BUTTONS: { type: ReportType; label: string }[] = [
  { type: "daily", label: "일간 운영 보고서" },
  { type: "weekly", label: "주간 성과 보고서" },
  { type: "monthly", label: "월간 성과 보고서" },
  { type: "audit", label: "세팅 오류 검수 보고서" },
];

export function ReportsView() {
  const { reports, createReportNow } = useAdPilot();
  const [activeReport, setActiveReport] = useState<GeneratedReport | null>(
    reports[0] ?? null
  );

  const handleGenerate = (type: ReportType) => {
    const rpt = createReportNow(type);
    setActiveReport(rpt);
  };

  const handleDownloadHtml = (report: GeneratedReport) => {
    const html = renderReportToHtml(report);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${report.id.toLowerCase()}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = (report: GeneratedReport) => {
    const html = renderReportToHtml(report);
    const win = window.open("", "_blank", "width=960,height=800");
    if (!win) return;
    win.document.open();
    win.document.write(html);
    win.document.close();
    setTimeout(() => {
      win.focus();
      win.print();
    }, 300);
  };

  const current =
    (activeReport && reports.find((r) => r.id === activeReport.id)) ??
    reports[0] ??
    null;

  const activeIdx = current
    ? Math.max(
        0,
        reports.findIndex((r) => r.id === current.id)
      )
    : -1;

  return (
    <div className="space-y-4">
      {/* 리포트 원클릭 생성 바 */}
      <div className="ax-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-950">
            자동 리포트 즉시 생성
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            현재 로드된 데이터와 이상 탐지 · 검수 결과를 통합해 8개 섹션 보고서를 생성합니다.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {REPORT_BUTTONS.map((btn) => (
            <button
              key={btn.type}
              onClick={() => handleGenerate(btn.type)}
              className="sharp-btn-primary"
            >
              <Plus className="w-3.5 h-3.5 text-[#bef759]" />
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* 좌측 생성 히스토리 (Sharp Folio 2컬럼 인덱스 네비게이션) */}
        <div className="xl:col-span-3 ax-card p-3.5 space-y-2.5 h-fit">
          <div className="flex items-center justify-between px-1">
            <span className="ax-index-label">REPORTS INDEX</span>
            <span className="font-mono text-[10.5px] text-[#737e7b] tabular-nums">
              {reports.length > 0
                ? `${String(activeIdx + 1).padStart(2, "0")} / ${String(reports.length).padStart(2, "0")}`
                : "00 / 00"}
            </span>
          </div>
          <div className="space-y-1">
            {reports.length === 0 ? (
              <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-dashed border-[#dee3e2] text-[11px] text-[#737e7b]">
                현재 데이터셋으로 생성된 보고서가 없습니다. 상단 버튼으로 즉시 생성하세요.
              </div>
            ) : (
              reports.map((r, idx) => {
                const isSelected = current?.id === r.id;
                return (
                  <button
                    key={r.id}
                    onClick={() => setActiveReport(r)}
                    className={`w-full text-left px-3 py-2.5 rounded-[6px] border text-xs transition-all duration-150 ${
                      isSelected
                        ? "bg-[#121716] border-[#121716] text-white"
                        : "bg-white border-transparent text-[#45504d] hover:bg-[#f6f8f7] hover:text-[#121716]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono text-[10px] font-semibold tabular-nums ${
                          isSelected ? "text-[#bef759]" : "text-[#737e7b]"
                        }`}
                      >
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="font-semibold truncate">{r.title}</span>
                    </div>
                    <div
                      className={`text-[10.5px] mt-1 pl-5 tabular-nums ${
                        isSelected ? "text-[#a6b0ad]" : "text-[#737e7b]"
                      }`}
                    >
                      {r.periodLabel} · {r.type.toUpperCase()}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* 우측 보고서 풀 뷰어 */}
        <div className="xl:col-span-9 ax-card p-5 sm:p-6 space-y-5">
          {!current ? (
            <div className="p-10 text-center text-xs text-[#737e7b]">
              상단 버튼을 눌러 보고서를 생성해 주세요.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#dee3e2] pb-4">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#007e60] font-mono">
                    AdPilot AX Automated Report ·{" "}
                    {current.dataSourceMode === "demo"
                      ? "DEMO DATA"
                      : "UPLOADED DATA"}
                  </span>
                  <h2 className="text-lg font-bold text-[#121716] mt-1">
                    {current.title}
                  </h2>
                  <p className="text-xs text-[#737e7b] mt-0.5 tabular-nums">
                    분석 기간: {current.periodLabel} · 생성 시각:{" "}
                    {current.generatedAt.slice(0, 19).replace("T", " ")} UTC
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleDownloadHtml(current)}
                    className="sharp-btn-secondary"
                  >
                    <Download className="w-3.5 h-3.5" />
                    HTML 저장
                  </button>
                  <button
                    onClick={() => handlePrintPdf(current)}
                    className="sharp-btn-accent"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    PDF 인쇄/저장
                  </button>
                </div>
              </div>

              {/* 1. Executive Summary */}
              <section className="space-y-1.5">
                <h3 className="text-xs font-bold text-[#121716] uppercase tracking-wide">
                  1. Executive Summary
                </h3>
                <div className="p-3.5 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2] text-xs text-[#121716] leading-relaxed">
                  {current.executiveSummary}
                </div>
              </section>

              {/* 2. 핵심 성과 지표 */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-[#121716] uppercase tracking-wide">
                  2. 핵심 성과 지표 (KPI)
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                  <div className="p-3 rounded-[6px] border border-[#dee3e2] bg-white">
                    <div className="text-[#737e7b]">광고비 (Spend)</div>
                    <div className="text-base font-bold text-[#121716] mt-0.5">
                      {formatKRW(current.kpiSnapshot.spend)}
                    </div>
                  </div>
                  <div className="p-3 rounded-[6px] border border-[#dee3e2] bg-white">
                    <div className="text-[#737e7b]">광고 매출 (Revenue)</div>
                    <div className="text-base font-bold text-[#121716] mt-0.5">
                      {formatKRW(current.kpiSnapshot.revenue)}
                    </div>
                    <div className="text-[11px] text-[#737e7b]">
                      GA4 매출 {formatKRW(current.kpiSnapshot.ga4Revenue)}
                      {current.kpiSnapshot.ga4RevenueStatus === "fallback"
                        ? " (대체값)"
                        : current.kpiSnapshot.ga4RevenueStatus === "mixed"
                          ? " (일부 대체)"
                          : " (실측)"}
                    </div>
                  </div>
                  <div className="p-3 rounded-[6px] border border-[#dee3e2] bg-white">
                    <div className="text-[#737e7b]">ROAS / CTR / CVR</div>
                    <div className="text-base font-bold text-[#007e60] mt-0.5">
                      {current.kpiSnapshot.roas ?? "—"}%
                    </div>
                    <div className="text-[11px] text-[#737e7b]">
                      CTR {current.kpiSnapshot.ctr ?? "—"}% · CVR{" "}
                      {current.kpiSnapshot.cvr ?? "—"}%
                    </div>
                  </div>
                  <div className="p-3 rounded-[6px] border border-[#dee3e2] bg-white">
                    <div className="text-[#737e7b]">CPA / 전환 (GA4)</div>
                    <div className="text-base font-bold text-[#121716] mt-0.5">
                      {formatKRW(current.kpiSnapshot.cpa)}
                    </div>
                    <div className="text-[11px] text-[#737e7b]">
                      {formatNumber(current.kpiSnapshot.conversions)}건 (GA4{" "}
                      {formatNumber(current.kpiSnapshot.ga4Conversions)}건
                      {current.kpiSnapshot.ga4ConversionsStatus === "fallback"
                        ? " · 대체값"
                        : current.kpiSnapshot.ga4ConversionsStatus === "mixed"
                          ? " · 일부 대체"
                          : " · 실측"}
                      )
                    </div>
                  </div>
                </div>
              </section>

              {/* 3. 기간별 성과 비교 */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-[#121716] uppercase tracking-wide">
                  3. 기간별 성과 비교 ({current.periodComparison.previousPeriodLabel} 대비)
                </h3>
                {!current.periodComparison.comparable &&
                  current.periodComparison.incomparableReason && (
                    <div className="p-2.5 rounded-[5px] bg-amber-50 border border-amber-200 text-[11.5px] text-amber-900">
                      <strong>비교 불가 (N/A):</strong>{" "}
                      {current.periodComparison.incomparableReason}
                    </div>
                  )}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs tabular-nums">
                  {[
                    { label: "광고비 변화", val: current.periodComparison.spendChangePct },
                    { label: "매출 변화", val: current.periodComparison.revenueChangePct },
                    { label: "ROAS 변화", val: current.periodComparison.roasChangePct },
                    { label: "CPA 변화", val: current.periodComparison.cpaChangePct },
                    { label: "전환 수 변화", val: current.periodComparison.conversionsChangePct },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="p-2.5 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]"
                    >
                      <div className="text-[11px] text-[#737e7b]">{item.label}</div>
                      <div className="text-sm font-bold text-[#121716] mt-0.5">
                        {item.val !== null
                          ? `${item.val > 0 ? "+" : ""}${item.val}%`
                          : "N/A"}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* 4. 매체 및 캠페인별 분석 */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-[#121716] uppercase tracking-wide">
                  4. 매체 및 캠페인별 분석
                </h3>
                <div className="overflow-x-auto border border-[#dee3e2] rounded-[6px]">
                  <table className="w-full text-xs tabular-nums">
                    <thead>
                      <tr className="bg-[#f8faf9] border-b border-[#dee3e2] text-[#737e7b]">
                        <th className="py-2 px-3 text-left font-medium">매체</th>
                        <th className="py-2 px-3 text-right font-medium">광고비</th>
                        <th className="py-2 px-3 text-right font-medium">매출</th>
                        <th className="py-2 px-3 text-right font-medium">ROAS</th>
                        <th className="py-2 px-3 text-right font-medium">CPA</th>
                        <th className="py-2 px-3 text-right font-medium">전환</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef1f0]">
                      {current.channelBreakdown.map((ch) => (
                        <tr key={ch.channel}>
                          <td className="py-2 px-3 font-medium text-[#121716]">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2 h-2 rounded-sm"
                                style={{ backgroundColor: getChannelColor(ch.channel) }}
                              />
                              {ch.channel}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right">
                            {formatKRW(ch.spend)}
                          </td>
                          <td className="py-2 px-3 text-right">
                            {formatKRW(ch.revenue)}
                          </td>
                          <td className="py-2 px-3 text-right font-semibold text-[#007e60]">
                            {ch.roas ?? "—"}%
                          </td>
                          <td className="py-2 px-3 text-right">
                            {formatKRW(ch.cpa)}
                          </td>
                          <td className="py-2 px-3 text-right">
                            {formatNumber(ch.conversions)}건
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs pt-1">
                  <div className="p-3 rounded-[6px] bg-[#eef7f4]/60 border border-[#b7ded2]">
                    <div className="font-semibold text-[#007e60] mb-1">
                      상위 효율 캠페인 (ROAS 기준)
                    </div>
                    <ul className="space-y-1 text-[#121716] tabular-nums">
                      {current.topCampaigns.slice(0, 3).map((c) => (
                        <li key={c.campaignId}>
                          • {c.campaignName}: <strong>{c.roas ?? "—"}%</strong> (CPA {formatKRW(c.cpa)})
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-3 rounded-[6px] bg-red-50/50 border border-red-200/70">
                    <div className="font-semibold text-red-900 mb-1">
                      개선 검토 캠페인 (하위 ROAS)
                    </div>
                    <ul className="space-y-1 text-[#121716] tabular-nums">
                      {current.bottomCampaigns.slice(0, 3).map((c) => (
                        <li key={c.campaignId}>
                          • {c.campaignName}: <strong>{c.roas ?? "—"}%</strong> (CPA {formatKRW(c.cpa)})
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>

              {/* 5. 이상 탐지 및 오류 검수 결과 */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-[#121716] uppercase tracking-wide">
                  5. 이상 탐지 및 오류 검수 결과 (성과 이상 {current.anomalies.length}건 · {current.auditSummary.totalCampaigns === 0 ? "설정 미검수: 데이터 없음" : `세팅 오류 ${current.auditSummary.errorCount}건 / 경고 ${current.auditSummary.warningCount}건`})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                  {current.anomalies.slice(0, 4).map((a) => (
                    <div
                      key={a.id}
                      className="p-2.5 rounded-[6px] border border-[#dee3e2] bg-[#f8faf9]"
                    >
                      <div className="flex items-center justify-between font-semibold text-[#121716]">
                        <span className="truncate">{a.campaignName}</span>
                        <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-red-100 text-red-700 shrink-0 ml-2">
                          {a.severity}
                        </span>
                      </div>
                      <div className="text-[#45504d] mt-1 text-[11.5px]">
                        [{a.detectedAt}] {a.metricName}: {a.evidence}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* 6. 성과 변화 원인에 대한 가설 */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-[#121716] uppercase tracking-wide">
                  6. 성과 변화 원인에 대한 가설
                </h3>
                <ul className="space-y-1.5 text-xs text-[#45504d] list-disc pl-4 leading-relaxed">
                  {current.hypotheses.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </section>

              {/* 7. 우선순위별 개선안 */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-[#121716] uppercase tracking-wide">
                  7. 우선순위별 개선안
                </h3>
                <div className="space-y-2">
                  {current.prioritizedActions.map((act, i) => (
                    <div
                      key={i}
                      className="p-3 rounded-[6px] border border-[#dee3e2] bg-[#f8faf9] text-xs flex flex-col sm:flex-row sm:items-center gap-2"
                    >
                      <span
                        className={`px-2 py-0.5 rounded-[4px] text-[10.5px] font-bold shrink-0 w-fit ${
                          act.priority.startsWith("P0")
                            ? "bg-red-100 text-red-700"
                            : act.priority.startsWith("P1")
                              ? "bg-[#eef7f4] text-[#007e60] border border-[#b7ded2]"
                              : "bg-[#e8eceb] text-[#45504d]"
                        }`}
                      >
                        {act.priority}
                      </span>
                      <div>
                        <div className="font-semibold text-[#121716]">
                          [{act.area}] {act.action}
                        </div>
                        <div className="text-[#45504d] mt-0.5">
                          {act.rationale}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* 8. 후속 확인 사항 */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold text-[#121716] uppercase tracking-wide">
                  8. 후속 확인 사항
                </h3>
                <ul className="space-y-1.5 text-xs text-[#45504d] list-disc pl-4 leading-relaxed">
                  {current.followUpChecks.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
