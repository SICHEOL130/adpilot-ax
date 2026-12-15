"use client";

import React, { useRef, useState } from "react";
import {
  Upload,
  Download,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Database,
  Loader2,
} from "lucide-react";
import { useAdPilot } from "@/context/AdPilotContext";
import {
  parseAdDataFile,
  recordsToCsv,
  recordsToXlsxBuffer,
} from "@/lib/csv-parser";
import { DEMO_DATA_SEED } from "@/lib/seed-data";
import { formatKRW, formatNumber, resolveGa4RecordSources } from "@/lib/metrics";
import { getChannelColor } from "@/lib/chart-theme";

export function DataSourcesView() {
  const {
    records,
    dataSourceMode,
    uploadedFileName,
    uploadWarnings,
    loadUploadedRecords,
    resetToDemoData,
    setActiveNav,
  } = useAdPilot();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const handleFile = async (file: File) => {
    setUploadStatus(null);
    setIsUploading(true);
    setUploadingFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseAdDataFile(buffer, file.name);
      loadUploadedRecords(parsed.records, file.name, parsed.warnings);
      setUploadStatus({
        type: "success",
        message: `'${file.name}' 업로드 완료 (${parsed.rowCount.toLocaleString()}행 반영, 스킵 ${parsed.skippedRows}행). 대시보드·이상탐지·AI 에이전트에 즉시 적용되었습니다.`,
      });
    } catch (err) {
      setUploadStatus({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "파일 파싱 중 오류가 발생했습니다.",
      });
    } finally {
      setIsUploading(false);
      setUploadingFileName(null);
    }
  };

  const handleDownloadSampleCsv = () => {
    const csv = recordsToCsv(records);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      dataSourceMode === "demo"
        ? `adpilot_ax_demo_90d_seed_${DEMO_DATA_SEED}.csv`
        : `adpilot_ax_current_dataset.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadXlsx = () => {
    const buffer = recordsToXlsxBuffer(records);
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      dataSourceMode === "demo"
        ? `adpilot_ax_demo_90d_seed_${DEMO_DATA_SEED}.xlsx`
        : `adpilot_ax_current_dataset.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const channelCounts = records.reduce<Record<string, number>>((acc, r) => {
    acc[r.channel] = (acc[r.channel] ?? 0) + 1;
    return acc;
  }, {});

  let ga4ConvMeasuredCount = 0;
  let ga4ConvFallbackCount = 0;
  let ga4RevMeasuredCount = 0;
  let ga4RevFallbackCount = 0;
  for (const r of records) {
    const { conversionsSource, revenueSource } = resolveGa4RecordSources(r);
    if (conversionsSource === "fallback") ga4ConvFallbackCount++;
    else ga4ConvMeasuredCount++;
    if (revenueSource === "fallback") ga4RevFallbackCount++;
    else ga4RevMeasuredCount++;
  }

  const channels = [
    { name: "Google Ads", key: "Google Ads" },
    { name: "Meta Ads", key: "Meta Ads" },
    { name: "Naver Search", key: "Naver Search" },
    { name: "Kakao Moment", key: "Kakao Moment" },
    { name: "Google Analytics 4 (GA4)", key: "GA4" },
  ];

  return (
    <div className="space-y-4">
      {/* 현재 데이터 소스 상태 */}
      <div className="ax-card p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#007e60]" />
            <h2 className="text-sm font-semibold text-[#121716]">
              현재 활성 데이터셋:{" "}
              {dataSourceMode === "demo"
                ? `DEMO DATA (재현 시드 #${DEMO_DATA_SEED})`
                : `사용자 업로드 (${uploadedFileName})`}
            </h2>
          </div>
          <p className="text-xs text-[#737e7b]">
            총 <strong className="text-[#121716]">{records.length.toLocaleString()}</strong>개 일별 소재
            레코드가 메모리에 로드되어 대시보드·캠페인·진단·에이전트·리포트·Research Lab A/B 분석과 실시간 연동 중입니다.
          </p>
          {dataSourceMode === "uploaded" && (
            <p className="text-xs text-[#45504d]">
              성과 데이터만 업로드됩니다. 샘플 설정·검색어·리포트·자동화 기록은 현재 데이터에 혼합하지 않습니다. GA4 출처(전환 실측 {ga4ConvMeasuredCount} / 대체 {ga4ConvFallbackCount} · 매출 실측 {ga4RevMeasuredCount} / 대체 {ga4RevFallbackCount})는 개별 관리되며 CSV·Excel 재다운로드 시에도 보존됩니다.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleDownloadSampleCsv}
            className="sharp-btn-secondary"
          >
            <Download className="w-3.5 h-3.5" />
            CSV 다운로드
          </button>
          <button
            onClick={handleDownloadXlsx}
            className="sharp-btn-secondary"
          >
            <Download className="w-3.5 h-3.5" />
            Excel (.xlsx) 다운로드
          </button>
          {dataSourceMode === "uploaded" && (
            <button
              onClick={() => {
                resetToDemoData();
                setUploadStatus({
                  type: "success",
                  message: "기본 90일 DEMO 데이터셋으로 복원되었습니다.",
                });
              }}
              className="sharp-btn-primary"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#bef759]" />
              DEMO 데이터로 복원
            </button>
          )}
        </div>
      </div>

      {/* CSV / Excel 업로드 박스 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 ax-card p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#121716]">
            CSV / Excel (.xlsx, .xls) 광고 데이터 업로드
          </h3>
          <p className="text-xs text-[#45504d]">
            샘플 CSV를 다운로드해 수치를 수정하거나, 보유 중인 광고 리포트 파일을
            업로드하면 대시보드 지표·이상 탐지(EWMA-Hybrid v2)·AI 에이전트·리포트가 즉시 재계산됩니다.
          </p>

          <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2] text-[11.5px] text-[#45504d] space-y-1">
            <div className="font-semibold text-[#121716]">
              업로드 검증 및 실제 데이터 전송 경로 안내
            </div>
            <div>
              • <strong>허용 규격 (업로드·AI Agent 서버 동일 적용):</strong> `.csv`, `.xlsx`, `.xls` / 최대 <strong>5MB</strong> · 최대 <strong>20,000행</strong> / 필수 컬럼(`date`, `channel`, `spend` 또는 `impressions` 등) 자동 검증 (초과 시 조용히 자르지 않고 오류 안내)
            </div>
            <div>
              • <strong>지표 검증:</strong> 잘못된 숫자, 음수, 소수 노출·클릭 수, 클릭 수가 노출 수보다 많은 행은 제외하고 원인을 표시합니다. GA4 컬럼 미제공 행은 매체 전환·매출 대체값으로 채우고 <code>GA4 대체값</code>으로 구분 표기합니다.
            </div>
            <div>
              • <strong>브라우저 처리 vs 자체 서버 전송:</strong> 파일 파싱·대시보드·이상 탐지·A/B 통계·리포트는 브라우저 메모리에서 처리되며 DB에 영구 저장되지 않습니다. 단, <strong>AI Agent에 질문할 때는 분석 실행을 위해 현재 로드된 데이터가 AdPilot AX 자체 서버(`/api/agent`)로 전송</strong>되어 요청 처리 후 즉시 폐기됩니다.
            </div>
            <div>
              • <strong>외부 LLM API 전송 조건:</strong> 기본 공개 데모 모드(<code>ENABLE_LIVE_LLM=false</code>)에서는 외부 LLM API로 데이터가 전혀 전송되지 않습니다. 서버 운영자가 <code>ENABLE_LIVE_LLM=true</code> 및 외부 API 키와 공유 비용 제한(Upstash Redis)을 설정한 경우에만 집계 요약 스니펫이 해당 LLM API로 전송됩니다.
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
            className={`border-2 border-dashed rounded-[6px] p-8 text-center transition-colors ${
              isDragging
                ? "border-[#007e60] bg-[#eef7f4]/50"
                : "border-[#cbd5d2] bg-[#f8faf9] hover:border-[#007e60]"
            }`}
          >
            {isUploading ? (
              <div className="space-y-2 py-2">
                <Loader2 className="w-7 h-7 text-[#007e60] mx-auto animate-spin" />
                <div className="text-xs font-semibold text-[#121716]">
                  &apos;{uploadingFileName}&apos; 파일 검증 및 파싱 중...
                </div>
                <p className="text-[11px] text-[#737e7b]">
                  브라우저 메모리에서 스키마·날짜·수치 유효성을 검사하고 있습니다.
                </p>
              </div>
            ) : (
              <>
                <Upload className="w-7 h-7 text-[#737e7b] mx-auto mb-2" />
                <div className="text-xs font-semibold text-[#121716]">
                  CSV 또는 Excel 파일을 여기에 끌어다 놓거나 선택하세요
                </div>
                <p className="text-[11px] text-[#737e7b] mt-1">
                  지원 컬럼: date, channel, campaign_name, spend, impressions, clicks,
                  conversions, revenue, ga4_conversions 등 (한글/영문 헤더 자동 인식). Instagram/Facebook은 channel 또는 sub_channel에 명시하세요. 미지원·누락 매체는 제외하고 안내합니다.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) handleFile(f);
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="sharp-btn-primary mt-3"
                >
                  <Upload className="w-3.5 h-3.5 text-[#bef759]" />
                  파일 선택하기
                </button>
              </>
            )}
          </div>

          {uploadStatus && (
            <div
              className={`p-3 rounded-[6px] border text-xs flex items-start justify-between gap-2 ax-panel-open ${
                uploadStatus.type === "success"
                  ? "bg-[#eef7f4] border-[#b7ded2] text-[#005f48]"
                  : "bg-red-50 border-red-200 text-red-900"
              }`}
            >
              <div className="flex items-start gap-2">
                {uploadStatus.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#007e60]" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#d94126]" />
                )}
                <span>{uploadStatus.message}</span>
              </div>
              {uploadStatus.type === "success" && (
                <button
                  onClick={() => setActiveNav("overview")}
                  className="underline font-semibold shrink-0 text-[#121716]"
                >
                  대시보드 보기
                </button>
              )}
            </div>
          )}

          {uploadWarnings.length > 0 && (
            <div className="p-3 rounded-[6px] bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <div className="font-semibold mb-1">
                데이터 정제 경고 ({uploadWarnings.length}건)
              </div>
              <ul className="list-disc pl-4 space-y-0.5">
                {uploadWarnings.slice(0, 5).map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
              {uploadWarnings.length > 5 && (
                <details className="text-[11px] text-amber-800 mt-1">
                  <summary className="cursor-pointer">나머지 {uploadWarnings.length - 5}건의 경고 보기</summary>
                  <ul className="list-disc pl-4 space-y-0.5 mt-1 max-h-48 overflow-y-auto">
                    {uploadWarnings.slice(5).map((w, i) => <li key={i}>{w}</li>)}
                  </ul>
                </details>
              )}
            </div>
          )}
        </div>

        {/* 매체 연동 상태 (정직한 표기 + 고정 매체 컬러) */}
        <div className="ax-card p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[#121716]">
            {dataSourceMode === "demo"
              ? "광고 매체 커넥터 상태"
              : "업로드 데이터 매체 현황"}
          </h3>
          <p className="text-[11.5px] text-[#737e7b]">
            {dataSourceMode === "demo"
              ? "실제 OAuth 광고 계정은 연동되지 않았으며, 허위 연동 표시 없이 투명하게 DEMO 상태를 명시합니다."
              : "업로드된 파일에 포함된 매체별 레코드 수입니다. 실제 매체 API는 미연동 상태입니다."}
          </p>
          <div className="space-y-2">
            {channels.map((c) => {
              const count = channelCounts[c.key] ?? 0;
              return (
                <div
                  key={c.name}
                  className="p-2.5 rounded-[5px] border border-[#dee3e2] bg-[#f8faf9] flex items-center justify-between text-xs"
                >
                  <span className="font-medium text-[#121716] inline-flex items-center gap-2">
                    <span
                      className="w-2 h-2 rounded-sm"
                      style={{
                        backgroundColor:
                          c.key === "GA4" ? "#6c7673" : getChannelColor(c.key),
                      }}
                    />
                    {c.name}
                  </span>
                  {dataSourceMode === "demo" ? (
                    <span className="sharp-badge-lime">
                      DEMO
                    </span>
                  ) : c.key === "GA4" ? (
                    <span
                      className={`text-[10.5px] px-2 py-0.5 rounded-[4px] font-medium tabular-nums ${
                        ga4ConvFallbackCount === 0 && ga4RevFallbackCount === 0
                          ? "bg-[#eef7f4] text-[#007e60] border border-[#b7ded2]"
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      전환 {ga4ConvMeasuredCount}/{records.length} · 매출 {ga4RevMeasuredCount}/{records.length} 실측
                    </span>
                  ) : count > 0 ? (
                    <span className="sharp-badge-data tabular-nums">
                      반영 ({count.toLocaleString()}행)
                    </span>
                  ) : (
                    <span className="text-[10.5px] px-2 py-0.5 rounded-[4px] bg-[#ecefed] text-[#737e7b] font-medium">
                      미포함
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 최근 레코드 미리보기 */}
      <div className="ax-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[#dee3e2] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#121716]">
            원시 데이터 미리보기 (최근 15행)
          </h3>
          <span className="text-xs text-[#737e7b] tabular-nums">
            전체 {records.length.toLocaleString()}행 중 15행 표시
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr className="bg-[#f8faf9] border-b border-[#dee3e2] text-[#737e7b]">
                <th className="py-2 px-3 text-left font-medium">일자</th>
                <th className="py-2 px-3 text-left font-medium">매체</th>
                <th className="py-2 px-3 text-left font-medium">캠페인</th>
                <th className="py-2 px-3 text-right font-medium">광고비</th>
                <th className="py-2 px-3 text-right font-medium">노출</th>
                <th className="py-2 px-3 text-right font-medium">클릭</th>
                <th className="py-2 px-3 text-right font-medium">전환 (GA4)</th>
                <th className="py-2 px-3 text-right font-medium">매출 (GA4)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f0]">
              {records.slice(-15).reverse().map((r) => {
                const { conversionsSource, revenueSource } =
                  resolveGa4RecordSources(r);
                return (
                <tr key={r.id} className="hover:bg-[#f8faf9]">
                  <td className="py-2 px-3">{r.date}</td>
                  <td className="py-2 px-3">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-1.5 h-1.5 rounded-sm"
                        style={{ backgroundColor: getChannelColor(r.channel) }}
                      />
                      {r.channel}{r.subChannel ? ` / ${r.subChannel}` : ""}
                    </span>
                  </td>
                  <td className="py-2 px-3 font-medium text-[#121716]">
                    {r.campaignName}
                  </td>
                  <td className="py-2 px-3 text-right">{formatKRW(r.spend)}</td>
                  <td className="py-2 px-3 text-right">
                    {formatNumber(r.impressions)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {formatNumber(r.clicks)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {r.conversions} ({r.ga4Conversions}
                    {conversionsSource === "fallback" ? " 대체" : " 실측"})
                  </td>
                  <td className="py-2 px-3 text-right">
                    {formatKRW(r.revenue)}{" "}
                    <span className="text-[10.5px] text-[#737e7b]">
                      ({formatKRW(r.ga4Revenue)}
                      {revenueSource === "fallback" ? " 대체" : " 실측"})
                    </span>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
