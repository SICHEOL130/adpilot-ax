"use client";

import React from "react";
import {
  Menu,
  SlidersHorizontal,
  ArrowUpRight,
  AlertTriangle,
} from "lucide-react";
import {
  ALL_CHANNELS,
  DatePreset,
  useAdPilot,
} from "@/context/AdPilotContext";
import { getChannelColor } from "@/lib/chart-theme";

const PAGE_META: Record<string, { title: string; desc: string }> = {
  overview: {
    title: "광고 성과",
    desc: "4개 매체 통합 KPI, 일별 추이, 전환 퍼널 및 GA4 정합성 현황",
  },
  campaigns: {
    title: "캠페인 관리",
    desc: "캠페인 성과 순위, 검색어 키워드 추천 및 수확체감 예산 시뮬레이션",
  },
  diagnostics: {
    title: "이상 탐지 및 검수",
    desc: "EWMA-Hybrid v2 실시간 이상 탐지 및 10종 캠페인 세팅 자동 검수",
  },
  agent: {
    title: "분석 에이전트",
    desc: "결정론적 8종 도구 호출 기반 원인 진단 및 담당자 승인형(Human-in-the-Loop) 제안",
  },
  creative: {
    title: "소재 스튜디오",
    desc: "4개 매체 규격별 카피 · A/B 변형 · 이미지/영상 기획안 및 금칙어 자동 검수",
  },
  automation: {
    title: "자동화",
    desc: "반복 광고 운영 파이프라인 실행, n8n JSON 내보내기 및 실측 소요시간 측정",
  },
  reports: {
    title: "리포트",
    desc: "일간 · 주간 · 월간 · 캠페인 · 검수 8섹션 보고서 생성 및 HTML/PDF 저장",
  },
  "data-sources": {
    title: "데이터 관리",
    desc: "90일 시뮬레이션 시드 관리 및 CSV · Excel 업로드/다운로드 즉시 반영",
  },
  research: {
    title: "리서치 랩",
    desc: "이상 탐지 6종 · 성과 예측 4종 · SLSQP 최적화 · 에이전트 평가 · A/B 통계 · 연구 보고서",
  },
  about: {
    title: "프로젝트 소개",
    desc: "비즈니스 애널리틱스 전공 연계 개인 연구 배경, 방법론, 실측 결과 및 한계",
  },
};

const PRESETS: { id: DatePreset; label: string }[] = [
  { id: "7d", label: "7일" },
  { id: "14d", label: "14일" },
  { id: "30d", label: "30일" },
  { id: "90d", label: "90일" },
  { id: "all", label: "전체" },
];

export function TopBar({ onOpenMobile }: { onOpenMobile: () => void }) {
  const {
    activeNav,
    datePreset,
    setDatePreset,
    customStartDate,
    customEndDate,
    setCustomDateRange,
    dateRangeValidation,
    selectedChannels,
    toggleChannel,
    activeDateRange,
    dataSourceMode,
    uploadedFileName,
    setActiveNav,
  } = useAdPilot();

  const meta = PAGE_META[activeNav] ?? PAGE_META.overview;
  const showGlobalFilters =
    activeNav === "overview" || activeNav === "campaigns";
  const [channelsOpen, setChannelsOpen] = React.useState(false);

  React.useEffect(() => {
    setChannelsOpen(false);
    window.scrollTo(0, 0);
  }, [activeNav]);

  return (
    <header className="mast">
      <div className="flex gap-3 items-center">
        <button
          className="lg:hidden p-1.5 rounded-md border border-[#dee3e2] text-[#121716] hover:bg-[#f2f4f3]"
          aria-label="메뉴 열기"
          onClick={onOpenMobile}
        >
          <Menu size={18} />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1>{meta.title}</h1>
            <button
              className="dataset"
              onClick={() => setActiveNav("data-sources")}
              title="데이터 소스 관리로 이동"
            >
              {dataSourceMode === "demo"
                ? "DEMO · 90일"
                : uploadedFileName || "업로드 데이터"}
            </button>
          </div>
          <p className="text-xs text-[#64706d] mt-1 hidden sm:block truncate">
            {meta.desc}
          </p>
        </div>
        {activeNav !== "reports" && (
          <button
            className="report-link shrink-0"
            onClick={() => setActiveNav("reports")}
          >
            리포트 <ArrowUpRight size={15} />
          </button>
        )}
      </div>

      {showGlobalFilters && (
        <div className="mt-4 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="period" role="group" aria-label="분석 기간 프리셋">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  aria-pressed={datePreset === p.id}
                  onClick={() => setDatePreset(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="dates">
              <input
                type="date"
                aria-label="시작일"
                value={
                  datePreset === "custom"
                    ? customStartDate
                    : activeDateRange.startDate
                }
                onChange={(e) =>
                  setCustomDateRange(
                    e.target.value,
                    datePreset === "custom"
                      ? customEndDate
                      : activeDateRange.endDate
                  )
                }
                className="bg-transparent text-[11.5px] text-[#121716] tabular-nums focus:outline-none"
              />
              <span className="text-[#9aa5a2] text-xs">–</span>
              <input
                type="date"
                aria-label="종료일"
                value={
                  datePreset === "custom"
                    ? customEndDate
                    : activeDateRange.endDate
                }
                onChange={(e) =>
                  setCustomDateRange(
                    datePreset === "custom"
                      ? customStartDate
                      : activeDateRange.startDate,
                    e.target.value
                  )
                }
                className="bg-transparent text-[11.5px] text-[#121716] tabular-nums focus:outline-none"
              />
            </div>
            <button
              className="filter-button"
              aria-expanded={channelsOpen}
              onClick={() => setChannelsOpen(!channelsOpen)}
            >
              <SlidersHorizontal size={14} />
              {selectedChannels.length === ALL_CHANNELS.length
                ? "전체 매체"
                : `매체 ${selectedChannels.length}개`}
            </button>
          </div>

          {channelsOpen && (
            <div className="ax-panel-open flex gap-2 flex-wrap pt-1 text-xs">
              {ALL_CHANNELS.map((ch) => {
                const active = selectedChannels.includes(ch);
                return (
                  <label
                    key={ch}
                    className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md border cursor-pointer transition-colors ${
                      active
                        ? "bg-[#f5f7f6] border-[#121716] text-[#121716] font-medium"
                        : "bg-white border-[#dee3e2] text-[#737e7b]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => toggleChannel(ch)}
                      className="sr-only"
                    />
                    <span
                      className="w-2 h-2 rounded-sm shrink-0"
                      style={{
                        backgroundColor: getChannelColor(ch),
                        opacity: active ? 1 : 0.3,
                      }}
                    />
                    {ch}
                  </label>
                );
              })}
            </div>
          )}

          {dateRangeValidation.error && (
            <div
              role="alert"
              className="ax-panel-open flex items-center gap-2 px-3 py-2 rounded-md bg-[#fdf3f2] border border-[#f2c4bd] text-xs text-[#b52c17]"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{dateRangeValidation.error}</span>
            </div>
          )}
          {!dateRangeValidation.error && dateRangeValidation.warning && (
            <div className="ax-panel-open flex items-center gap-2 px-3 py-2 rounded-md bg-[#fdf8ee] border border-[#ebd7ad] text-xs text-[#8f570b]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{dateRangeValidation.warning}</span>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
