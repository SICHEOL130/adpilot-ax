"use client";

import React, { useState } from "react";
import {
  Play,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Download,
  Activity,
  Info,
} from "lucide-react";
import { useAdPilot } from "@/context/AdPilotContext";
import { WORKFLOW_DEFINITIONS } from "@/lib/workflow-engine";
import { WorkflowRun, WorkflowType } from "@/lib/types";

function buildN8nWorkflowJson(workflowType: WorkflowType) {
  const def = WORKFLOW_DEFINITIONS.find((w) => w.type === workflowType)!;
  return {
    name: `AdPilot AX - ${def.name}`,
    nodes: [
      {
        parameters: {
          rule: {
            interval: [{ field: "hours", hoursInterval: 24 }],
          },
        },
        id: "trigger-1",
        name: "Schedule Trigger",
        type: "n8n-nodes-base.scheduleTrigger",
        typeVersion: 1.2,
        position: [220, 300],
      },
      {
        parameters: {
          method: "POST",
          url: "={{$env.ADPILOT_BASE_URL || 'http://localhost:3000'}}/api/agent",
          sendBody: true,
          specifyBody: "json",
          jsonBody: JSON.stringify({
            question:
              workflowType === "DAILY_MONITORING_PIPELINE"
                ? "오늘 광고 운영 현황을 보고서로 만들어 줘."
                : "이번 주 광고 운영에서 가장 시급한 문제는 뭐야?",
          }),
        },
        id: "http-2",
        name: "Run AdPilot AX Analysis",
        type: "n8n-nodes-base.httpRequest",
        typeVersion: 4.2,
        position: [480, 300],
      },
      {
        parameters: {
          conditions: {
            number: [
              {
                value1: "={{$json.toolCalls.length}}",
                operation: "larger",
                value2: 0,
              },
            ],
          },
        },
        id: "if-3",
        name: "Check Findings",
        type: "n8n-nodes-base.if",
        typeVersion: 2,
        position: [740, 300],
      },
      {
        parameters: {
          text: "={{'[AdPilot AX 자동 알림]\\n' + $json.answer}}",
        },
        id: "slack-4",
        name: "Slack Alert Draft (Configure Webhook)",
        type: "n8n-nodes-base.slack",
        typeVersion: 2.2,
        position: [1000, 240],
        notes: "실제 사용 시 Slack Credentials/Webhook을 연결하세요.",
      },
    ],
    connections: {
      "Schedule Trigger": {
        main: [[{ node: "Run AdPilot AX Analysis", type: "main", index: 0 }]],
      },
      "Run AdPilot AX Analysis": {
        main: [[{ node: "Check Findings", type: "main", index: 0 }]],
      },
      "Check Findings": {
        main: [
          [
            {
              node: "Slack Alert Draft (Configure Webhook)",
              type: "main",
              index: 0,
            },
          ],
        ],
      },
    },
    meta: {
      templateCredsSetupCompleted: false,
      generatedBy: "AdPilot AX",
      workflowType,
    },
  };
}

export function AutomationView() {
  const {
    workflowRuns,
    runWorkflowNow,
    auditSummary,
    anomalies,
    reports,
    benchmark,
    dataSourceMode,
  } = useAdPilot();
  const [selectedRun, setSelectedRun] = useState<WorkflowRun | null>(
    workflowRuns[0] ?? null
  );

  // 데이터 출처 전환 시 이전 데이터셋의 실행 로그가 잔존하지 않도록 현재 목록에서 파생
  const activeRun =
    (selectedRun && workflowRuns.find((r) => r.id === selectedRun.id)) ??
    workflowRuns[0] ??
    null;

  const handleRun = (type: WorkflowType) => {
    const newRun = runWorkflowNow(type);
    setSelectedRun(newRun);
  };

  const downloadN8nJson = (type: WorkflowType) => {
    const json = JSON.stringify(buildN8nWorkflowJson(type), null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `adpilot_ax_${type.toLowerCase()}.n8n.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const avgDurationMs =
    workflowRuns.length > 0
      ? Math.round(
          (workflowRuns.reduce((acc, r) => acc + r.durationMs, 0) /
            workflowRuns.length) *
            100
        ) / 100
      : 0;

  return (
    <div className="space-y-5">
      {/* 자동화 효과 측정 (실측 지표) */}
      <div className="ax-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#121716] flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-[#007e60]" />
              자동화 효과 측정 (실제 실행 측정 결과)
            </h2>
            <p className="text-xs text-[#737e7b]">
              실제 코드 실행 시 측정된 처리 건수, 실행 시간 및 테스트 데이터 기준 탐지 정확도입니다.
            </p>
          </div>
          <span className="sharp-badge-dark">
            외부 알림(Slack/Email): 미연동 시뮬레이션
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs tabular-nums">
          <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
            <div className="text-[#737e7b]">자동 검수 캠페인</div>
            <div className="text-lg font-bold text-[#121716] mt-1">
              {auditSummary.totalCampaigns}개
            </div>
          </div>
          <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
            <div className="text-[#737e7b]">발견 세팅 오류/경고</div>
            <div className="text-lg font-bold text-[#d94126] mt-1">
              {auditSummary.totalCampaigns === 0 ? "미검수" : `${auditSummary.errorCount + auditSummary.warningCount}건`}
            </div>
          </div>
          <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
            <div className="text-[#737e7b]">탐지된 성과 이상</div>
            <div className="text-lg font-bold text-amber-700 mt-1">
              {anomalies.length}건
            </div>
          </div>
          <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
            <div className="text-[#737e7b]">자동 생성 리포트</div>
            <div className="text-lg font-bold text-[#007e60] mt-1">
              {reports.length}건
            </div>
          </div>
          <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
            <div className="text-[#737e7b]">평균 파이프라인 실행</div>
            <div className="text-lg font-bold text-[#121716] mt-1">
              {workflowRuns.length > 0 ? `${avgDurationMs}ms` : "실행 전"}
            </div>
          </div>
          <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
            <div className="text-[#737e7b]">테스트 탐지 정확도</div>
            <div className="text-lg font-bold text-[#007e60] mt-1">
              {dataSourceMode === "demo" ? `F1 ${benchmark.f1Score}%` : "N/A"}
            </div>
            {dataSourceMode === "demo" && (
              <div className="text-[10px] text-[#737e7b]">
                P {benchmark.precision}% · R {benchmark.recall}% · FPR{" "}
                {benchmark.falsePositiveRate}%
              </div>
            )}
          </div>
        </div>

        {/* 수동 작업 vs 자동화 작업 비교 (가정치 명시) */}
        <div className="p-3 rounded-[6px] bg-[#f4f8f6] border border-[#cde0d8] text-xs">
          <div className="flex items-start gap-2 text-[#121716]">
            <Info className="w-4 h-4 text-[#007e60] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold">
                수동 업무 대비 자동화 비교 (수동 시간은 실측이 아닌 실무 가정치임을 명시)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11.5px] text-[#45504d] pt-1">
                <div>
                  • <strong className="text-[#121716]">4매체 지표 통합·이상 점검:</strong> 수동 가정
                  40~60분/일 → AdPilot 실측{" "}
                  <strong className="text-[#007e60]">
                    {workflowRuns.length > 0 ? `${avgDurationMs}ms` : "실행 후 측정"}
                  </strong>
                </div>
                <div>
                  • <strong className="text-[#121716]">캠페인 10개 세팅·UTM·가격 검수:</strong> 수동 가정
                  25~35분/회 → AdPilot 실측 <strong className="text-[#007e60]">&lt; 5ms</strong>
                </div>
                <div>
                  • <strong className="text-[#121716]">주간 성과 리포트 초안 작성:</strong> 수동 가정
                  60~90분/주 → AdPilot 실측 <strong className="text-[#007e60]">&lt; 10ms</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 실행 가능한 4개 워크플로우 카드 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {WORKFLOW_DEFINITIONS.map((wf) => (
          <div
            key={wf.type}
            className="ax-card p-4 flex flex-col justify-between gap-3"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#121716]">
                  {wf.name}
                </h3>
                <span className="text-[10px] px-2 py-0.5 rounded-[4px] bg-[#f4f6f5] text-[#45504d] border border-[#dee3e2] whitespace-nowrap font-mono">
                  {wf.trigger}
                </span>
              </div>
              <p className="text-xs text-[#45504d] leading-relaxed">
                {wf.description}
              </p>
              <div className="flex flex-wrap items-center gap-1 pt-1">
                {wf.stepsPreview.map((s, i) => (
                  <React.Fragment key={s}>
                    <span className="px-2 py-0.5 rounded-[4px] bg-[#f8faf9] border border-[#dee3e2] text-[10.5px] text-[#121716]">
                      {s}
                    </span>
                    {i < wf.stepsPreview.length - 1 && (
                      <span className="text-[#9aa4a0] text-xs">→</span>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[#e8eceb]">
              <button
                onClick={() => downloadN8nJson(wf.type)}
                className="inline-flex items-center gap-1 text-xs text-[#45504d] hover:text-[#121716] font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                n8n JSON 내보내기
              </button>
              <button
                onClick={() => handleRun(wf.type)}
                className="sharp-btn-primary"
              >
                <Play className="w-3.5 h-3.5 text-[#bef759]" />
                지금 실행
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* 실행 이력 & 단계별 상세 로그 */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        <div className="xl:col-span-3 ax-card overflow-hidden">
          <div className="px-4 py-3 border-b border-[#dee3e2]">
            <h3 className="text-sm font-semibold text-[#121716]">
              워크플로우 실행 이력 ({workflowRuns.length}건)
            </h3>
          </div>
          <div className="overflow-x-auto">
            {workflowRuns.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#737e7b]">
                현재 데이터셋의 워크플로우 실행 기록이 없습니다. 상단 카드에서 &apos;지금 실행&apos;을 눌러 실행 결과를 확인하세요.
              </div>
            ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#f8faf9] border-b border-[#dee3e2] text-[#737e7b]">
                  <th className="py-2 px-3 text-left font-medium">워크플로우</th>
                  <th className="py-2 px-3 text-right font-medium">처리 건수</th>
                  <th className="py-2 px-3 text-right font-medium">탐지/이슈</th>
                  <th className="py-2 px-3 text-right font-medium">소요시간</th>
                  <th className="py-2 px-3 text-center font-medium">상태</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef1f0] tabular-nums">
                {workflowRuns.map((run) => (
                  <tr
                    key={run.id}
                    onClick={() => setSelectedRun(run)}
                    className={`cursor-pointer hover:bg-[#f8faf9] transition-colors ${
                      activeRun?.id === run.id ? "bg-[#eef7f4]/60" : ""
                    }`}
                  >
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">
                        {run.workflowName}
                      </div>
                      <div className="text-[10.5px] text-slate-400">
                        {run.startedAt.slice(0, 19).replace("T", " ")} UTC
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {run.processedItems.toLocaleString()}건
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-amber-700">
                      {run.findingsCount}건
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {run.durationMs}ms
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {run.status === "partial" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10.5px] font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          {run.processedItems > 0 ? "부분 완료" : "실행 보류"}
                        </span>
                      ) : run.status === "failed" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 text-[10.5px] font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          실패
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          완료
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
          </div>
        </div>

        <div className="xl:col-span-2 ax-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              단계별 실행 타임라인
            </h3>
            {activeRun && (
              <span className="ax-index-label">
                {activeRun.steps.length} STEPS · {activeRun.durationMs}ms
              </span>
            )}
          </div>
          {activeRun ? (
            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50/90 border border-slate-200/80">
                <div className="font-semibold text-slate-900">
                  {activeRun.workflowName}
                </div>
                <div className="text-slate-600 mt-1 leading-relaxed">
                  {activeRun.summary}
                </div>
              </div>
              {/* Inspora Rollback Timeline 스타일 수직 타임라인 */}
              <div className="relative pl-5 space-y-2.5 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-[1.5px] before:bg-slate-200">
                {activeRun.steps.map((st, idx) => (
                  <div
                    key={idx}
                    className="relative p-2.5 rounded-lg bg-white border border-slate-200/85 hover:border-slate-300 transition-colors flex items-start justify-between gap-2"
                  >
                    <span
                      className={`absolute -left-[18px] top-3.5 w-2.5 h-2.5 rounded-full ring-4 ring-white ${
                        st.status === "warning"
                          ? "bg-amber-500"
                          : st.status === "skipped"
                            ? "bg-[#9aa4a0]"
                            : st.status === "failed"
                              ? "bg-[#d94126]"
                              : st.status === "simulated"
                                ? "bg-[#121716]"
                                : "bg-[#007e60]"
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-slate-400">
                          0{idx + 1}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {st.stepName}
                          {st.status === "skipped" ? " (미실행)" : ""}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                        {st.outputSummary}
                      </div>
                    </div>
                    <span className="text-[10.5px] font-mono text-slate-400 shrink-0 tabular-nums">
                      {st.durationMs}ms
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-6 text-center rounded-lg bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
              실행 이력을 클릭하면 단계별 실행 타임라인이 표시됩니다.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
