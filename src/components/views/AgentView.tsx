"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Bot,
  Send,
  Wrench,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Loader2,
  RotateCcw,
  AlertTriangle,
  Calendar,
  Database,
  Layers,
} from "lucide-react";
import { useAdPilot } from "@/context/AdPilotContext";
import { AgentMessage } from "@/lib/types";

function extractAnalysisScope(
  msg: AgentMessage,
  dataMinDate: string,
  dataMaxDate: string,
  rowCount: number
) {
  const calls = msg.toolCalls ?? [];
  let periodLabel = dataMinDate && dataMaxDate ? `${dataMinDate} ~ ${dataMaxDate}` : "전체 기간";
  const targets: string[] = [];
  for (const tc of calls) {
    const args = tc.arguments ?? {};
    if (typeof args.startDate === "string" && typeof args.endDate === "string") {
      periodLabel = `${args.startDate} ~ ${args.endDate}`;
    } else if (typeof args.days === "number") {
      periodLabel = `최근 ${args.days}일 (종료일 ${dataMaxDate})`;
    }
    if (typeof args.channel === "string" && args.channel) {
      targets.push(`매체: ${args.channel}`);
    }
    if (typeof args.subChannel === "string" && args.subChannel) {
      targets.push(`세부 매체: ${args.subChannel}`);
    }
    if (typeof args.campaignName === "string" && args.campaignName) {
      targets.push(`캠페인: ${args.campaignName}`);
    }
  }
  const uniqueTargets = Array.from(new Set(targets));
  const isLimited =
    /찾을 수 없|보유 기간|포함되어 있지 않|존재하지 않는|올바르지 않|비교 기간 데이터가 부족|데이터가 없습니다/.test(
      msg.content
    );
  const totalMs = calls.reduce((acc, c) => acc + (c.executionMs ?? 0), 0);
  return {
    periodLabel,
    targetLabel: uniqueTargets.length > 0 ? uniqueTargets.join(" · ") : "전체 매체·캠페인",
    rowCount,
    totalMs: Math.round(totalMs * 10) / 10,
    isLimited,
  };
}

const PRESET_QUESTIONS = [
  "지난주보다 광고 성과가 떨어진 이유가 뭐야?",
  "현재 가장 성과가 좋은 캠페인은 뭐야?",
  "광고비를 줄여야 할 캠페인을 찾아줘.",
  "Meta 광고 CPA가 상승한 이유를 분석해 줘.",
  "이번 주 광고 운영에서 가장 시급한 문제는 뭐야?",
  "광고비 100만 원을 추가한다면 어떻게 배분하는 게 좋을까?",
  "오늘 광고 운영 현황을 보고서로 만들어 줘.",
];

function renderFormattedText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function AgentView() {
  const {
    records,
    campaigns,
    thresholds,
    dataSourceMode,
    uploadedFileName,
    createReportNow,
    dateRangeValidation,
  } = useAdPilot();
  const dataDateSpan = useMemo(
    () => ({
      min: dateRangeValidation.dataMinDate,
      max: dateRangeValidation.dataMaxDate,
    }),
    [dateRangeValidation.dataMinDate, dateRangeValidation.dataMaxDate]
  );
  const [providerInfo, setProviderInfo] = useState<{
    mode: "live-ai" | "demo-deterministic";
    provider: string;
  } | null>(null);

  const buildWelcomeMessage = (
    mode: "demo" | "uploaded",
    fileName: string | null,
    rowCount: number
  ): AgentMessage => ({
    id: `welcome-${mode}-${fileName ?? "demo"}`,
    role: "assistant",
    timestamp: new Date().toISOString(),
    content:
      mode === "demo"
        ? `안녕하세요. **AdPilot AX 광고 운영 에이전트**입니다. 현재 **DEMO DATA (${rowCount.toLocaleString()}행)** 기준으로 결정론적 분석 도구(기간 비교, 캠페인 집계, 이상 탐지, 세팅 검수, 예산 시뮬레이션 등)를 호출해 근거 수치와 함께 답변합니다. 실제 예산·입찰 변경은 담당자 승인 없이는 자동 실행되지 않습니다.`
        : `**업로드 데이터(${fileName ?? "사용자 파일"}, ${rowCount.toLocaleString()}행)**로 분석 대상이 전환되었습니다. 이전 샘플 데이터와 혼합하지 않고 업로드된 데이터만 대상으로 기간·매체·캠페인 검증과 지표 분석을 수행합니다.`,
  });

  const [messages, setMessages] = useState<AgentMessage[]>(() => [
    buildWelcomeMessage(dataSourceMode, uploadedFileName, records.length),
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>(
    {}
  );

  useEffect(() => {
    setMessages([
      buildWelcomeMessage(dataSourceMode, uploadedFileName, records.length),
    ]);
    setExpandedTools({});
    setErrorMsg(null);
  }, [dataSourceMode, uploadedFileName, records.length]);

  useEffect(() => {
    fetch("/api/agent")
      .then((r) => r.json())
      .then((data) => setProviderInfo(data))
      .catch(() =>
        setProviderInfo({
          mode: "demo-deterministic",
          provider: "Rule-based Tool-Calling Demo Engine",
        })
      );
  }, []);

  const sendQuestion = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || loading) return;

    setErrorMsg(null);
    const userMsg: AgentMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: q,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          records,
          campaigns,
          thresholds,
          dataSourceMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "에이전트 응답 처리 실패");
      }

      // 보고서 요청 질문이면 실제 Reports 탭에도 동기화 추가
      if (q.includes("보고서") || q.includes("리포트")) {
        createReportNow("daily");
      }

      const assistantMsg: AgentMessage = {
        id: `asst-${Date.now()}`,
        role: "assistant",
        content: data.answer,
        timestamp: new Date().toISOString(),
        mode: data.mode,
        provider: data.provider,
        toolCalls: data.toolCalls,
        sections: data.sections,
        proposals: data.proposals,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "요청 중 오류가 발생했습니다."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleApproval = (
    msgId: string,
    proposalId: string,
    status: "approved" | "rejected"
  ) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.proposals) return m;
        return {
          ...m,
          proposals: m.proposals.map((p) =>
            p.id === proposalId ? { ...p, approvalStatus: status } : p
          ),
        };
      })
    );
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
      {/* 좌측: 모드 상태 & 추천 질문 패널 (Sharp Aside 스타일) */}
      <div className="xl:col-span-1 space-y-4">
        <div className="ax-card p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="ax-index-label">AGENT MODE</span>
            <span
              className={
                providerInfo?.mode === "live-ai"
                  ? "sharp-badge-data"
                  : "sharp-badge-dark"
              }
            >
              {providerInfo?.mode === "live-ai" ? "LIVE AI API" : "DETERMINISTIC DEMO"}
            </span>
          </div>
          <p className="text-[11.5px] font-medium text-[#121716] leading-relaxed">
            {providerInfo?.provider ?? "실행 모드 확인 중..."}
          </p>
          <div className="pt-2.5 border-t border-[#e8eceb] text-[11px] text-[#737e7b] flex items-start gap-1.5 leading-relaxed">
            <ShieldCheck className="w-3.5 h-3.5 text-[#007e60] shrink-0 mt-0.5" />
            <span>
              질의 시 현재 데이터(최대 20,000행)가 분석을 위해 자체 서버(<code>/api/agent</code>)로 전송되며 영구 저장되지 않습니다. 외부 LLM API는 <code>ENABLE_LIVE_LLM=true</code>일 때만 호출되며, 모든 변경안은{" "}
              <strong className="text-[#121716]">승인형(Human-in-the-Loop)</strong>으로 보호됩니다.
            </span>
          </div>
        </div>

        <div className="ax-card p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="ax-index-label">QUICK PROMPTS</span>
            <span className="text-[10.5px] text-[#737e7b]">클릭 시 즉시 분석</span>
          </div>
          <div className="space-y-1.5">
            {PRESET_QUESTIONS.map((q, idx) => (
              <button
                key={q}
                disabled={loading}
                onClick={() => sendQuestion(q)}
                className="group w-full text-left px-3 py-2 rounded-[6px] border border-[#dee3e2] bg-[#f8faf9] text-xs text-[#45504d] hover:bg-white hover:border-[#121716] hover:text-[#121716] transition-all duration-150 disabled:opacity-50 flex items-start gap-2"
              >
                <span className="font-mono text-[10px] text-[#737e7b] group-hover:text-[#007e60] font-semibold mt-0.5">
                  0{idx + 1}
                </span>
                <span className="leading-snug">{q}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 우측: 대화 및 도구 호출 로그 창 (Sharp Dense AI Agent) */}
      <div className="xl:col-span-3 ax-card flex flex-col min-h-[640px] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#dee3e2] bg-[#f8faf9] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={
                dataSourceMode === "demo"
                  ? "sharp-badge-lime"
                  : "sharp-badge-data"
              }
            >
              {dataSourceMode === "demo"
                ? "분석 대상: DEMO DATA"
                : `분석 대상: ${uploadedFileName ?? "업로드 데이터"}`}
            </span>
            <span className="text-[11px] text-[#737e7b] tabular-nums">
              {records.length.toLocaleString()}행 · 보유 기간 {dataDateSpan.min || "—"} ~ {dataDateSpan.max || "—"} · 설정 {campaigns.length}건
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setMessages([
                buildWelcomeMessage(
                  dataSourceMode,
                  uploadedFileName,
                  records.length
                ),
              ]);
              setExpandedTools({});
              setErrorMsg(null);
            }}
            className="sharp-btn-secondary !py-1 !px-2.5 !text-[11px]"
          >
            <RotateCcw className="w-3 h-3" />
            대화 초기화
          </button>
        </div>
        <div className="flex-1 p-4 space-y-4 overflow-y-auto max-h-[68vh] bg-[#fcfdfd]">
          {messages.map((msg) => {
            const scope =
              msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0
                ? extractAnalysisScope(
                    msg,
                    dataDateSpan.min,
                    dataDateSpan.max,
                    records.length
                  )
                : null;
            const isWelcome = msg.id.startsWith("welcome-");
            const isLimited =
              msg.role === "assistant" &&
              !isWelcome &&
              (scope?.isLimited ||
                /찾을 수 없|보유 기간|포함되어 있지 않|존재하지 않는|올바르지 않|데이터가 없습니다/.test(
                  msg.content
                ));
            return (
            <div
              key={msg.id}
              className={`flex ax-page-enter ${
                msg.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-3xl rounded-[6px] p-3.5 text-xs leading-relaxed ${
                  msg.role === "user"
                    ? "bg-[#121716] text-white border border-[#121716]"
                    : "bg-white border border-[#dee3e2] text-[#121716] w-full"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                    {msg.role === "assistant" && (
                      <Bot className="w-3.5 h-3.5 text-[#007e60]" />
                    )}
                    <span>
                      {msg.role === "user" ? "담당자 질문" : "AdPilot AX Agent"}
                    </span>
                    {msg.role === "assistant" && !isWelcome && (
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] text-[10px] font-semibold ${
                          isLimited
                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                            : "bg-[#eef7f4] text-[#007e60] border border-[#b7ded2]"
                        }`}
                      >
                        {isLimited ? (
                          <>
                            <AlertTriangle className="w-2.5 h-2.5" />
                            데이터 범위 제한 · 안내
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            분석 완료
                          </>
                        )}
                      </span>
                    )}
                    {msg.mode && (
                      <span className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-mono bg-[#f4f6f5] text-[#45504d] border border-[#dee3e2]">
                        {msg.mode === "live-ai"
                          ? "Live AI + Tools"
                          : "Deterministic Tools"}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] opacity-65 tabular-nums font-mono">
                    {msg.timestamp.slice(11, 19)} UTC
                  </span>
                </div>

                {/* 분석 범위 메타데이터 스트립 (기간 · 대상 · 데이터 범위) */}
                {scope && (
                  <div className="mb-2.5 px-2.5 py-1.5 rounded-[5px] bg-[#f8faf9] border border-[#e6ecea] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#45504d]">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-[#007e60]" />
                      <strong className="text-[#121716]">분석 기간:</strong>{" "}
                      <span className="tabular-nums">{scope.periodLabel}</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Layers className="w-3 h-3 text-[#007e60]" />
                      <strong className="text-[#121716]">범위:</strong>{" "}
                      {scope.targetLabel}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Database className="w-3 h-3 text-[#007e60]" />
                      <strong className="text-[#121716]">데이터:</strong>{" "}
                      <span className="tabular-nums">{scope.rowCount.toLocaleString()}행</span>
                    </span>
                  </div>
                )}

                {/* 본문 */}
                <div className="whitespace-pre-wrap text-[13px]">
                  {msg.role === "assistant"
                    ? renderFormattedText(msg.content)
                    : msg.content}
                </div>

                {/* 호출된 도구 추적 로그 */}
                {msg.toolCalls && msg.toolCalls.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-[#e8eceb]">
                    <button
                      onClick={() =>
                        setExpandedTools((prev) => ({
                          ...prev,
                          [msg.id]: !prev[msg.id],
                        }))
                      }
                      className="flex items-center gap-1.5 text-[11px] font-semibold text-[#007e60] hover:underline"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      <span>
                        실행된 분석 도구 {msg.toolCalls.length}개 (총{" "}
                        {scope?.totalMs ?? 0}ms) · 입출력 근거{" "}
                        {expandedTools[msg.id] ? "접기" : "펼치기"}
                      </span>
                      {expandedTools[msg.id] ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {msg.toolCalls.map((t, i) => (
                        <span
                          key={`${t.toolName}-${i}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[5px] bg-[#f8faf9] border border-[#dee3e2] text-[11px] font-mono text-[#121716]"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#007e60]" />
                          {t.toolName}()
                          <span className="text-[#737e7b] tabular-nums">
                            {t.executionMs}ms
                          </span>
                        </span>
                      ))}
                    </div>

                    {expandedTools[msg.id] && (
                      <div className="mt-2 space-y-2 ax-panel-open">
                        {msg.toolCalls.map((t, i) => (
                          <div
                            key={`detail-${t.toolName}-${i}`}
                            className="p-2.5 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2] text-[11px]"
                          >
                            <div className="flex items-center justify-between font-mono font-semibold text-[#121716]">
                              <span>{t.toolName}</span>
                              <span className="text-[#007e60] tabular-nums">
                                {t.executionMs}ms
                              </span>
                            </div>
                            <div className="text-[#45504d] mt-1">
                              {t.resultSummary}
                            </div>
                            <pre className="mt-1.5 p-2 rounded-[5px] bg-[#121716] text-[#e8f0ed] overflow-x-auto text-[10px]">
                              {JSON.stringify(
                                { args: t.arguments, output: t.rawSnippet },
                                null,
                                2
                              )}
                            </pre>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 계산 결과 / 분석 근거 / 개선안·가설 명확 구분 */}
                {msg.sections && (
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div className="p-2.5 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
                      <div className="text-[11px] font-bold text-[#121716] mb-1">
                        1. 계산 결과 · 확인 사실 (Data Facts)
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-[11.5px] text-[#45504d]">
                        {msg.sections.verifiedFacts.map((f, idx) => (
                          <li key={idx}>{f}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-2.5 rounded-[6px] bg-[#eef7f4]/60 border border-[#b7ded2]">
                      <div className="text-[11px] font-bold text-[#007e60] mb-1">
                        2. 분석 근거 · 추론 (Inference)
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-[11.5px] text-[#121716]">
                        {msg.sections.dataInferences.map((f, idx) => (
                          <li key={idx}>{f}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-2.5 rounded-[6px] bg-amber-50/50 border border-amber-200/80">
                      <div className="text-[11px] font-bold text-amber-900 mb-1">
                        3. 개선안 · 추가 검증 가설 (Actions &amp; Hypotheses)
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-[11.5px] text-amber-950">
                        {msg.sections.hypothesesToVerify.map((f, idx) => (
                          <li key={idx}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {/* 승인 대기 액션 제안서 (Human-in-the-Loop) */}
                {msg.proposals && msg.proposals.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-[#e8eceb] space-y-2">
                    <div className="text-[11px] font-semibold text-[#121716]">
                      담당자 검토 및 승인 필요 개선안 (자동 집행 안 함)
                    </div>
                    {msg.proposals.map((p) => (
                      <div
                        key={p.id}
                        className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="space-y-0.5">
                          <div className="font-semibold text-[#121716]">
                            {p.title}{" "}
                            <span className="text-[10px] font-normal text-[#737e7b]">
                              ({p.channel} · {p.campaignName})
                            </span>
                          </div>
                          <div className="text-[11.5px] text-[#45504d]">
                            제안 변경: {p.proposedChange}
                          </div>
                          <div className="text-[11px] text-[#737e7b]">
                            기대 효과: {p.expectedImpact}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {p.approvalStatus === "pending" ? (
                            <>
                              <button
                                onClick={() =>
                                  handleApproval(msg.id, p.id, "approved")
                                }
                                className="sharp-btn-accent !py-1.5 !px-2.5 !text-[11px]"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                승인(기록)
                              </button>
                              <button
                                onClick={() =>
                                  handleApproval(msg.id, p.id, "rejected")
                                }
                                className="sharp-btn-secondary !py-1.5 !px-2.5 !text-[11px]"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                보류
                              </button>
                            </>
                          ) : p.approvalStatus === "approved" ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[#eef7f4] text-[#007e60] border border-[#b7ded2] text-[11px] font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              승인 완료 (적용 대기 큐 등록)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-[#f4f6f5] text-[#45504d] border border-[#dee3e2] text-[11px] font-medium">
                              <Clock className="w-3.5 h-3.5" />
                              담당자 보류 처리됨
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            );
          })}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-[#45504d] px-3 py-2 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2] w-fit">
              <Loader2 className="w-4 h-4 animate-spin text-[#007e60]" />
              <span>결정론적 분석 도구 실행 및 응답 검증 중...</span>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="mx-4 mb-2 px-3 py-2 rounded-[6px] bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* 입력 폼 (Sharp 프롬프트 바) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="p-3.5 border-t border-[#dee3e2] bg-[#f8faf9]"
        >
          <div className="flex items-center gap-2 p-1.5 rounded-[7px] bg-white border border-[#dee3e2] focus-within:border-[#121716] transition-colors">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="예: 지난주보다 광고 성과가 떨어진 이유가 뭐야? / 2026년 11월 1일~10일 성과 알려줘"
              className="flex-1 text-xs px-2.5 py-1.5 bg-transparent text-[#121716] placeholder:text-[#737e7b] focus:outline-none"
              maxLength={500}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="sharp-btn-primary !py-2 !px-3.5"
            >
              <Send className="w-3.5 h-3.5 text-[#bef759]" />
              분석 실행
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
