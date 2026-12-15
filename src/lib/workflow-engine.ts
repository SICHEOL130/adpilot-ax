import {
  AnomalyThresholds,
  CampaignSetting,
  DailyAdRecord,
  DataSourceMode,
  WorkflowRun,
  WorkflowStepLog,
  WorkflowType,
} from "./types";
import { calculateMetrics } from "./metrics";
import { DEFAULT_ANOMALY_THRESHOLDS, detectAnomalies } from "./anomaly-detector";
import { auditCampaignSettings } from "./campaign-auditor";
import { generateCreativePackageDeterministic } from "./creative-engine";
import { generateReport } from "./report-generator";

export interface WorkflowDefinition {
  type: WorkflowType;
  name: string;
  description: string;
  trigger: string;
  n8nFile: string;
  stepsPreview: string[];
}

export const WORKFLOW_DEFINITIONS: WorkflowDefinition[] = [
  {
    type: "DAILY_MONITORING_PIPELINE",
    name: "일간 성과 모니터링 → 이상 탐지 → 리포트 자동화",
    description:
      "매체 4종 데이터 정제, KPI 계산, EWMA-Hybrid v2 기반 이상 탐지, 원인 가설 요약 및 일간 리포트 초안 생성까지 일괄 수행합니다.",
    trigger: "매일 09:00 KST (또는 수동 즉시 실행)",
    n8nFile: "automations/n8n/01_daily_monitoring_report.json",
    stepsPreview: [
      "광고 데이터 수집·정제",
      "지표(ROAS/CPA/CTR/GA4) 계산",
      "하이브리드 이상 탐지",
      "원인 분석 요약",
      "일간 보고서 생성",
    ],
  },
  {
    type: "CAMPAIGN_QA_PIPELINE",
    name: "캠페인 세팅 오류 자동 검수 → 수정안 생성",
    description:
      "신규·운영 중 캠페인의 일정, 예산, 중복명, UTM, URL 형식, 전환 이벤트, 가격 일치, 금칙어를 전수 검수합니다.",
    trigger: "캠페인 등록/수정 시 또는 집행 전 QA",
    n8nFile: "automations/n8n/02_campaign_qa_guard.json",
    stepsPreview: [
      "캠페인 메타데이터 로드",
      "10종 세팅 규칙 자동 검수",
      "오류/경고/통과 분류",
      "수정 가이드 생성",
      "담당자 알림 초안(시뮬레이션)",
    ],
  },
  {
    type: "CREATIVE_COMPLIANCE_PIPELINE",
    name: "광고 소재 변형 생성 → 브랜드·규격 검수 → 승인 대기",
    description:
      "CTR 하락 캠페인을 탐지해 신규 소재 변형을 자동 생성하고 금칙어·가격·매체 글자수 검수 후 담당자 검토 큐에 올립니다.",
    trigger: "CTR 급락 감지 시 자동 트리거",
    n8nFile: "automations/n8n/03_creative_refresh_qa.json",
    stepsPreview: [
      "저성과(CTR 하락) 캠페인 식별",
      "매체별 신규 카피·A/B 변형 생성",
      "금칙어·가격·규격 자동 검수",
      "담당자 승인 대기 큐 등록",
    ],
  },
  {
    type: "DROP_ALERT_PIPELINE",
    name: "성과 급락·트래킹 누락 탐지 → 원인 분석 → 알림 초안 생성",
    description:
      "전환 0건 누락, 예산 초과, 무효 클릭 의심 등 Critical 이슈를 추출해 Slack/이메일 알림 초안을 생성합니다.",
    trigger: "매 2시간 체크 (또는 수동 실행)",
    n8nFile: "automations/n8n/04_critical_drop_alert.json",
    stepsPreview: [
      "최근 7일 이상치 스캔",
      "Critical/High 이슈 필터링",
      "매체 vs GA4 괴리 대조",
      "Slack/Email 알림 초안 생성",
    ],
  },
];

/**
 * 실제 워크플로우를 실행하고 단계별 실행 시간(ms), 처리 건수, 탐지 결과를 측정합니다.
 */
export function executeWorkflow(params: {
  workflowType: WorkflowType;
  records: DailyAdRecord[];
  campaigns: CampaignSetting[];
  thresholds?: AnomalyThresholds;
  dataSourceMode: DataSourceMode;
}): WorkflowRun {
  const {
    workflowType,
    records,
    campaigns,
    thresholds = DEFAULT_ANOMALY_THRESHOLDS,
    dataSourceMode,
  } = params;

  const def = WORKFLOW_DEFINITIONS.find((w) => w.type === workflowType)!;
  const startedAt = new Date().toISOString();
  const totalStart = performance.now();
  const steps: WorkflowStepLog[] = [];
  let processedItems = 0;
  let findingsCount = 0;
  let summary = "";

  const runStep = <T,>(
    stepName: string,
    fn: () => { result: T; outputSummary: string; status?: WorkflowStepLog["status"] }
  ): T => {
    const t0 = performance.now();
    const out = fn();
    const durationMs = Math.max(0.1, Math.round((performance.now() - t0) * 100) / 100);
    steps.push({
      stepName,
      status: out.status ?? "success",
      durationMs,
      outputSummary: out.outputSummary,
    });
    return out.result;
  };

  const missingRequiredSettings = campaigns.length === 0 && (workflowType === "CAMPAIGN_QA_PIPELINE" || workflowType === "CREATIVE_COMPLIANCE_PIPELINE");
  if (missingRequiredSettings) {
    summary = "성과 파일에 캠페인 설정·상품 정보가 없어 해당 워크플로우를 실행하지 않았습니다. Diagnostics에서 설정을 직접 입력하거나 샘플 데이터로 체험하세요.";
    runStep("필수 설정 데이터 검증", () => ({ result: null, status: "skipped", outputSummary: summary }));
  } else if (workflowType === "DAILY_MONITORING_PIPELINE") {
    const validRecords = runStep("광고 데이터 수집 및 정제", () => {
      const cleaned = records.filter((r) => r.spend >= 0 && r.impressions >= 0);
      return {
        result: cleaned,
        outputSummary: `${cleaned.length.toLocaleString()}개 일별 소재 레코드 정제 완료 (${dataSourceMode === "demo" ? "DEMO DATA" : "업로드 데이터"})`,
      };
    });

    const metrics = runStep("핵심 광고 지표 계산", () => {
      const m = calculateMetrics(validRecords);
      return {
        result: m,
        outputSummary: `총 광고비 ₩${m.spend.toLocaleString()} · ROAS ${m.roas ?? "—"}% · CPA ₩${(m.cpa ?? 0).toLocaleString()}`,
      };
    });

    const anomalies = runStep("하이브리드 이상 탐지 (EWMA-Hybrid v2)", () => {
      const found = detectAnomalies(validRecords, thresholds);
      const crit = found.filter((a) => a.severity === "critical").length;
      return {
        result: found,
        status: crit > 0 ? "warning" : "success",
        outputSummary: `총 ${found.length}건 탐지 (Critical ${crit}건)`,
      };
    });

    const audit = runStep("캠페인 설정 연동 확인", () => {
      const a = auditCampaignSettings(campaigns);
      return {
        result: a,
        status: a.totalCampaigns === 0 ? "skipped" : a.errorCount > 0 || a.warningCount > 0 ? "warning" : "success",
        outputSummary: a.totalCampaigns === 0 ? "미검수: 캠페인 설정 데이터가 없어 검수를 수행하지 않았습니다." : `${a.totalCampaigns}개 캠페인 검수 · 오류 ${a.errorCount}건 · 경고 ${a.warningCount}건`,
      };
    });

    const report = runStep("일간 보고서 자동 생성", () => {
      const rpt = generateReport({
        type: "daily",
        records: validRecords,
        anomalies,
        auditSummary: audit,
        dataSourceMode,
      });
      return {
        result: rpt,
        outputSummary: `리포트 '${rpt.title}' 생성 완료 (우선 개선안 ${rpt.prioritizedActions.length}건)`,
      };
    });

    processedItems = validRecords.length;
    findingsCount = anomalies.length;
    summary = `레코드 ${validRecords.length.toLocaleString()}건 분석 완료 · ROAS ${metrics.roas ?? "—"}% · 이상 ${anomalies.length}건 · 리포트(${report.id}) 생성${audit.totalCampaigns === 0 ? " · 설정 미검수(데이터 없음)" : ""}`;
  } else if (workflowType === "CAMPAIGN_QA_PIPELINE") {
    const loaded = runStep("캠페인 설정 데이터 로드", () => ({
      result: campaigns,
      outputSummary: `${campaigns.length}개 캠페인 메타데이터 로드`,
    }));

    const audit = runStep("10종 세팅 규칙 자동 검수", () => {
      const res = auditCampaignSettings(loaded);
      return {
        result: res,
        status: res.errorCount > 0 ? "warning" : "success",
        outputSummary: `통과 ${res.passedCampaigns}개 · 오류 ${res.errorCount}건 · 경고 ${res.warningCount}건 (URL 실제 접속은 미수행)`,
      };
    });

    runStep("오류 분류 및 수정 가이드 생성", () => {
      const errors = audit.issues.filter((i) => i.severity === "error");
      return {
        result: errors,
        outputSummary: `즉시 수정 필요 항목 ${errors.length}건에 대한 수정 가이드 생성 완료`,
      };
    });

    runStep("담당자 검수 리포트 알림 초안 (시뮬레이션)", () => ({
      result: true,
      status: "simulated",
      outputSummary:
        "Slack/이메일 외부 인증 미연동 상태 — 알림 메시지 초안만 생성됨(실제 발송 안 함)",
    }));

    processedItems = campaigns.length;
    findingsCount = audit.errorCount + audit.warningCount;
    summary = `${campaigns.length}개 캠페인 검수 완료: 오류 ${audit.errorCount}건, 경고 ${audit.warningCount}건 발견`;
  } else if (workflowType === "CREATIVE_COMPLIANCE_PIPELINE") {
    const anomalies = runStep("소재 피로도(CTR 급락) 캠페인 식별", () => {
      const ctrDrops = detectAnomalies(records, thresholds).filter(
        (a) => a.type === "CTR_DROP"
      );
      return {
        result: ctrDrops,
        outputSummary: `CTR 급락 캠페인 ${new Set(ctrDrops.map((c) => c.campaignId)).size}개 식별`,
      };
    });

    const creative = runStep("매체별 신규 광고 소재 변형 생성", () => {
      const target = campaigns[1] ?? campaigns[0];
      const gen = generateCreativePackageDeterministic({
        productName: target?.productName || "루미에르 베리어 크림 50ml",
        productDescription: "건조한 겨울철 피부 장벽을 탄탄하게 채워주는 고보습 데일리 크림",
        price: target?.productPrice || 49000,
        targetAudience: "25-39세 건조·민감 피부 고객",
        objective: "Conversion",
        tone: "신뢰/전문",
        brandGuideKeywords: ["저자극", "장벽케어"],
        forbiddenWords: ["완치", "100%"],
        channels: ["Google Ads", "Meta Ads", "Naver Search", "Kakao Moment"],
      });
      return {
        result: gen,
        outputSummary: `4개 매체 카피 + A/B 테스트 3안 + 이미지 프롬프트 + 영상 스토리보드 생성`,
      };
    });

    runStep("브랜드 가이드·금칙어·규격 자동 검수", () => {
      const passCount = creative.complianceChecks.filter(
        (c) => c.status === "pass"
      ).length;
      return {
        result: creative.complianceChecks,
        outputSummary: `검수 ${creative.complianceChecks.length}항목 중 ${passCount}건 통과 (전체 상태: ${creative.overallStatus.toUpperCase()})`,
      };
    });

    runStep("담당자 승인 대기 큐 등록 (시뮬레이션)", () => ({
      result: true,
      status: "simulated",
      outputSummary: "자동 매체 업로드 차단 정책에 따라 담당자 승인 대기 상태로 저장됨",
    }));

    processedItems = Math.max(1, anomalies.length);
    findingsCount = creative.complianceChecks.filter((c) => c.status !== "pass").length;
    summary = `소재 교체 대상 탐지 후 4매체 신규 소재·검수 패키지 생성 완료 (상태: ${creative.overallStatus.toUpperCase()})`;
  } else {
    // DROP_ALERT_PIPELINE
    const anomalies = runStep("최근 7일 이상 징후 스캔", () => {
      const list = detectAnomalies(records, thresholds);
      return {
        result: list,
        outputSummary: `전체 ${list.length}건 이상 징후 스캔 완료`,
      };
    });

    const urgent = runStep("Critical / High 우선순위 필터링", () => {
      const filtered = anomalies.filter(
        (a) => a.severity === "critical" || a.severity === "high"
      );
      return {
        result: filtered,
        status: filtered.length > 0 ? "warning" : "success",
        outputSummary: `긴급 대응 대상 ${filtered.length}건 추출`,
      };
    });

    runStep("매체 vs GA4 트래킹 불일치 대조", () => {
      const ga4Issues = anomalies.filter(
        (a) => a.type === "GA4_DISCREPANCY" || a.type === "CONVERSION_DROP_ZERO"
      );
      return {
        result: ga4Issues,
        outputSummary: `트래킹/GA4 불일치 관련 ${ga4Issues.length}건 분리 태깅 완료`,
      };
    });

    runStep("Slack/이메일 긴급 알림 초안 생성 (시뮬레이션)", () => ({
      result: true,
      status: "simulated",
      outputSummary: `긴급 이슈 ${urgent.length}건 요약 알림 초안 생성 완료 (외부 Webhook 미연동: 시뮬레이션)`,
    }));

    processedItems = records.length;
    findingsCount = urgent.length;
    summary = `긴급 이상 징후 ${urgent.length}건 추출 및 담당자 알림 초안 생성 완료`;
  }

  const durationMs = Math.max(
    1,
    Math.round((performance.now() - totalStart) * 100) / 100
  );

  return {
    id: `WF-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    workflowType,
    workflowName: def.name,
    startedAt,
    durationMs,
    processedItems,
    findingsCount,
    status: steps.some((step) => step.status === "skipped") ? "partial" : "success",
    externalDeliveryMode: "simulated",
    steps,
    summary,
  };
}
