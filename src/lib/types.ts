export type AdChannel =
  | "Google Ads"
  | "Meta Ads"
  | "Naver Search"
  | "Kakao Moment";

export type DataSourceMode = "demo" | "uploaded";

export interface DailyAdRecord {
  id: string;
  date: string; // YYYY-MM-DD
  channel: AdChannel;
  /** 명시적으로 제공된 세부 매체. 이름에서 추론하지 않음. */
  subChannel?: "Instagram" | "Facebook";
  campaignId: string;
  campaignName: string;
  adGroup: string;
  creativeId: string;
  creativeName: string;
  creativeFormat: "Image" | "Video" | "Carousel" | "Search Text";
  dailyBudget: number;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  revenue: number;
  ga4Conversions: number;
  ga4Revenue: number;
  /** GA4 전환수 컬럼의 실제 측정 여부(measured) vs 매체 전환 대체값 여부(fallback) */
  ga4ConversionsSource?: "measured" | "fallback";
  /** GA4 매출 컬럼의 실제 측정 여부(measured) vs 매체 매출 대체값 여부(fallback) */
  ga4RevenueSource?: "measured" | "fallback";
  /** 하위 호환 요약 플래그: 전환·매출 모두 measured일 때만 measured */
  ga4Source?: "measured" | "fallback";
  targetRoas: number; // e.g., 350 (%)
  targetCpa: number; // e.g., 25000 (KRW)
}

export interface CampaignSetting {
  campaignId: string;
  campaignName: string;
  channel: AdChannel;
  status: "Active" | "Paused" | "Draft";
  objective: "Conversion" | "Traffic" | "Awareness" | "Retargeting";
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  dailyBudget: number;
  totalBudget: number;
  targetAudience: string;
  conversionEvent: string;
  landingUrl: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  productName: string;
  productPrice: number;
  adHeadline: string;
  adCopy: string;
  targetRoas: number;
  targetCpa: number;
}

export interface SearchTermRecord {
  id: string;
  channel: "Google Ads" | "Naver Search";
  campaignName: string;
  adGroup: string;
  searchTerm: string;
  matchType: "Broad" | "Phrase" | "Exact";
  impressions: number;
  clicks: number;
  spend: number;
  conversions: number;
  revenue: number;
}

export interface CalculatedMetrics {
  spend: number;
  revenue: number;
  impressions: number;
  clicks: number;
  conversions: number;
  ga4Conversions: number;
  ga4Revenue: number;
  ctr: number | null; // %
  cpc: number | null; // KRW
  cpm: number | null; // KRW
  cpa: number | null; // KRW
  cvr: number | null; // %
  roas: number | null; // %
  ga4DiscrepancyPct: number | null; // % (실측 GA4 전환 행 기준, 실측 0건 시 null)
  /** GA4 전환수 출처 상태: 실제 측정(measured), 혼합(mixed), 매체 대체값(fallback) */
  ga4ConversionsStatus?: "measured" | "mixed" | "fallback";
  /** GA4 매출 출처 상태: 실제 측정(measured), 혼합(mixed), 매체 대체값(fallback) */
  ga4RevenueStatus?: "measured" | "mixed" | "fallback";
  /** 전체 GA4 출처 요약: 전환·매출 모두 measured일 때만 measured */
  ga4MeasurementStatus?: "measured" | "mixed" | "fallback";
  ga4ConversionsMeasuredRows?: number;
  ga4RevenueMeasuredRows?: number;
  totalRows?: number;
  targetRoas: number;
  targetCpa: number;
  budgetTotal: number;
  budgetUtilizationPct: number | null;
}

export interface DailySeriesPoint extends CalculatedMetrics {
  date: string;
}

export interface ChannelSummary extends CalculatedMetrics {
  channel: AdChannel;
  campaignCount: number;
  spendSharePct: number;
}

export interface CampaignSummary extends CalculatedMetrics {
  campaignId: string;
  campaignName: string;
  channel: AdChannel;
  daysActive: number;
}

export interface CreativeSummary extends CalculatedMetrics {
  creativeId: string;
  creativeName: string;
  creativeFormat: DailyAdRecord["creativeFormat"];
  channel: AdChannel;
  campaignName: string;
}

export type AnomalySeverity = "critical" | "high" | "medium";
export type AnomalyStatus = "open" | "acknowledged" | "resolved";

export type AnomalyType =
  | "SPEND_SPIKE"
  | "CTR_DROP"
  | "CPC_SPIKE"
  | "CPA_RISE"
  | "CVR_DROP"
  | "ROAS_BELOW_TARGET"
  | "BUDGET_OVERRUN"
  | "CONVERSION_DROP_ZERO"
  | "ABNORMAL_CLICK_CVR"
  | "GA4_DISCREPANCY";

export interface AnomalyItem {
  id: string;
  detectedAt: string; // YYYY-MM-DD
  channel: AdChannel;
  campaignId: string;
  campaignName: string;
  type: AnomalyType;
  severity: AnomalySeverity;
  metricName: string;
  previousValue: number;
  currentValue: number;
  changePct: number | null;
  zScore: number | null;
  evidence: string;
  recommendation: string;
  status: AnomalyStatus;
}

export interface AnomalyThresholds {
  zScoreThreshold: number; // default 2.0
  spendSpikePct: number; // default 45
  ctrDropPct: number; // default -30
  cpcSpikePct: number; // default 35
  cpaRisePct: number; // default 40
  cvrDropPct: number; // default -35
  roasBelowTargetRatio: number; // default 0.75 (75% of target)
  budgetOverrunPct: number; // default 115
  ga4DiscrepancyPct: number; // default 25
  lookbackDays: number; // default 14
}

export interface GroundTruthAnomaly {
  campaignId: string;
  type: AnomalyType;
  startDate: string;
  endDate: string;
  description: string;
}

export type AuditSeverity = "pass" | "warning" | "error";

export interface AuditIssue {
  id: string;
  campaignId: string;
  campaignName: string;
  channel: AdChannel;
  ruleCode: string;
  ruleName: string;
  severity: AuditSeverity;
  field: string;
  detail: string;
  fixSuggestion: string;
  note?: string;
}

export interface AuditSummary {
  totalCampaigns: number;
  passedCampaigns: number;
  warningCount: number;
  errorCount: number;
  passCount: number;
  issues: AuditIssue[];
  urlLiveCheckPerformed: false; // 항상 명시
}

export interface KeywordRecommendation {
  searchTerm: string;
  channel: "Google Ads" | "Naver Search";
  campaignName: string;
  action: "ADD_EXACT" | "EXCLUDE_NEGATIVE";
  spend: number;
  clicks: number;
  conversions: number;
  roas: number | null;
  cpa: number | null;
  reason: string;
}

export interface CreativeInput {
  productName: string;
  productDescription: string;
  price: number;
  discountPrice?: number;
  targetAudience: string;
  objective: "Conversion" | "Traffic" | "Awareness" | "Retargeting";
  tone: "신뢰/전문" | "트렌디/감성" | "직관/혜택 강조" | "미니멀/프리미엄";
  brandGuideKeywords: string[];
  forbiddenWords: string[];
  channels: AdChannel[];
}

export interface ChannelCreativeCopy {
  channel: AdChannel;
  headlines: string[];
  descriptions: string[];
  cta: string;
  specLimits: {
    headlineMaxChars: number;
    descriptionMaxChars: number;
    referenceNote: string;
  };
}

export interface CreativeComplianceCheck {
  category:
    | "금칙어"
    | "과장 표현"
    | "가격/혜택 일치"
    | "브랜드 가이드"
    | "매체 길이 규격";
  status: AuditSeverity;
  channel?: AdChannel;
  detail: string;
  suggestion: string;
}

export interface CreativeGenerationResult {
  id: string;
  createdAt: string;
  mode: "ai" | "rule-based-demo";
  input: CreativeInput;
  channelCopies: ChannelCreativeCopy[];
  abTestVariants: {
    variant: "A (혜택 직관형)" | "B (문제해결형)" | "C (사회적 증거형)";
    headline: string;
    body: string;
    cta: string;
    hypothesis: string;
  }[];
  imagePrompts: {
    concept: string;
    aspectRatio: string;
    promptEn: string;
    promptKo: string;
  }[];
  videoStoryboard: {
    scene: string;
    durationSec: string;
    visual: string;
    caption: string;
    voiceover: string;
  }[];
  complianceChecks: CreativeComplianceCheck[];
  overallStatus: AuditSeverity;
}

export interface BudgetAllocationInput {
  channel: AdChannel;
  currentBudget: number;
  proposedBudget: number;
  minBudget: number;
  maxBudget: number;
}

export interface BudgetSimulationChannelResult {
  channel: AdChannel;
  currentBudget: number;
  proposedBudget: number;
  budgetDeltaPct: number;
  baselineConversions: number;
  projectedConversions: number;
  baselineRevenue: number;
  projectedRevenue: number;
  baselineCpa: number | null;
  projectedCpa: number | null;
  baselineRoas: number | null;
  projectedRoas: number | null;
}

export interface BudgetSimulationResult {
  isSimulationNotice: string;
  totalCurrentBudget: number;
  totalProposedBudget: number;
  totalBaselineConversions: number;
  totalProjectedConversions: number;
  totalBaselineRevenue: number;
  totalProjectedRevenue: number;
  baselineRoas: number | null;
  projectedRoas: number | null;
  baselineCpa: number | null;
  projectedCpa: number | null;
  channels: BudgetSimulationChannelResult[];
  aiRecommendationSummary: string;
}

export interface AgentToolCall {
  toolName: string;
  arguments: Record<string, unknown>;
  executionMs: number;
  resultSummary: string;
  rawSnippet: unknown;
}

export interface AgentActionProposal {
  id: string;
  title: string;
  channel: AdChannel | "All";
  campaignName: string;
  proposedChange: string;
  expectedImpact: string;
  requiresApproval: true;
  approvalStatus: "pending" | "approved" | "rejected";
}

export interface AgentMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  mode?: "live-ai" | "demo-deterministic";
  provider?: string;
  toolCalls?: AgentToolCall[];
  sections?: {
    verifiedFacts: string[];
    dataInferences: string[];
    hypothesesToVerify: string[];
  };
  proposals?: AgentActionProposal[];
}

export type WorkflowType =
  | "DAILY_MONITORING_PIPELINE"
  | "CAMPAIGN_QA_PIPELINE"
  | "CREATIVE_COMPLIANCE_PIPELINE"
  | "DROP_ALERT_PIPELINE";

export interface WorkflowStepLog {
  stepName: string;
  status: "success" | "warning" | "failed" | "simulated" | "skipped";
  durationMs: number;
  outputSummary: string;
}

export interface WorkflowRun {
  id: string;
  workflowType: WorkflowType;
  workflowName: string;
  startedAt: string;
  durationMs: number;
  processedItems: number;
  findingsCount: number;
  status: "success" | "partial" | "failed";
  externalDeliveryMode: "simulated" | "live-webhook";
  steps: WorkflowStepLog[];
  summary: string;
}

export type ReportType =
  | "daily"
  | "weekly"
  | "monthly"
  | "campaign"
  | "audit";

export interface GeneratedReport {
  id: string;
  type: ReportType;
  title: string;
  periodLabel: string;
  generatedAt: string;
  dataSourceMode: DataSourceMode;
  executiveSummary: string;
  kpiSnapshot: CalculatedMetrics;
  periodComparison: {
    currentPeriodLabel: string;
    previousPeriodLabel: string;
    comparable: boolean;
    incomparableReason: string | null;
    expectedDays: number;
    currentObservedDays: number;
    previousObservedDays: number;
    spendChangePct: number | null;
    revenueChangePct: number | null;
    roasChangePct: number | null;
    cpaChangePct: number | null;
    conversionsChangePct: number | null;
  };
  channelBreakdown: ChannelSummary[];
  topCampaigns: CampaignSummary[];
  bottomCampaigns: CampaignSummary[];
  anomalies: AnomalyItem[];
  auditSummary: AuditSummary;
  hypotheses: string[];
  prioritizedActions: {
    priority: "P0 (즉시)" | "P1 (이번 주)" | "P2 (검토)";
    area: string;
    action: string;
    rationale: string;
  }[];
  followUpChecks: string[];
}

export interface DetectionBenchmarkResult {
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  precision: number;
  recall: number;
  f1Score: number;
  falsePositiveRate: number;
  evaluatedCampaignDays: number;
  executionMs: number;
}
