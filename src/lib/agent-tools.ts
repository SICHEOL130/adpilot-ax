import {
  AdChannel,
  AgentActionProposal,
  AgentToolCall,
  AnomalyThresholds,
  CampaignSetting,
  DailyAdRecord,
  DataSourceMode,
} from "./types";
import {
  aggregateByCampaign,
  aggregateByChannel,
  aggregateByCreative,
  calculateMetrics,
  computePercentChange,
  evaluatePeriodComparisonCoverage,
  filterRecords,
  formatKRW,
  getDateBounds,
  isValidCalendarDate,
  isValidDateString,
  shiftDate,
} from "./metrics";
import { DEFAULT_ANOMALY_THRESHOLDS, detectAnomalies } from "./anomaly-detector";
import { auditCampaignSettings } from "./campaign-auditor";
import {
  optimizeBudgetProposal,
  simulateBudgetAllocation,
} from "./budget-simulator";
import { generateReport } from "./report-generator";

export interface AgentContext {
  records: DailyAdRecord[];
  campaigns: CampaignSetting[];
  thresholds?: AnomalyThresholds;
  dataSourceMode: DataSourceMode;
}

export interface DeterministicAgentOutput {
  answer: string;
  toolCalls: AgentToolCall[];
  sections: {
    verifiedFacts: string[];
    dataInferences: string[];
    hypothesesToVerify: string[];
  };
  proposals: AgentActionProposal[];
}

export const AGENT_TOOL_DEFINITIONS = [
  {
    type: "function" as const,
    function: {
      name: "compare_periods",
      description:
        "지정된 기간 또는 최근 N일과 직전 동일 기간의 광고비, 매출, ROAS, CPA, 전환 수 변화율을 비교합니다.",
      parameters: {
        type: "object",
        properties: {
          days: { type: "number", description: "비교할 기간 일수 (기본 7)" },
          startDate: { type: "string", description: "시작일 YYYY-MM-DD (선택)" },
          endDate: { type: "string", description: "종료일 YYYY-MM-DD (선택)" },
          channel: { type: "string", description: "특정 매체 필터 (선택)" },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_campaign_performance",
      description:
        "지정 기간의 캠페인별 ROAS, CPA, 광고비, 전환, 예산 소진율 순위를 조회합니다.",
      parameters: {
        type: "object",
        properties: {
          days: { type: "number", description: "조회 일수 (기본 7)" },
          startDate: { type: "string", description: "시작일 YYYY-MM-DD (선택)" },
          endDate: { type: "string", description: "종료일 YYYY-MM-DD (선택)" },
          channel: { type: "string", description: "특정 매체 필터 (선택)" },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_detected_anomalies",
      description:
        "EWMA-Hybrid v2 운영 이상 탐지 엔진으로 이상 징후를 조회합니다.",
      parameters: {
        type: "object",
        properties: {
          channel: { type: "string", description: "특정 매체 필터 (선택)" },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "calculate_kpi_breakdown",
      description: "지정 기간의 매체별 KPI(ROAS, CPA, CTR, CVR, GA4 괴리율)를 계산합니다.",
      parameters: {
        type: "object",
        properties: {
          days: { type: "number", description: "조회 일수 (기본 7)" },
          startDate: { type: "string", description: "시작일 YYYY-MM-DD (선택)" },
          endDate: { type: "string", description: "종료일 YYYY-MM-DD (선택)" },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "compare_creatives",
      description: "지정 기간의 광고 소재별 매출, ROAS, CTR, 전환 성과를 비교합니다.",
      parameters: {
        type: "object",
        properties: {
          days: { type: "number", description: "조회 일수 (기본 7)" },
          startDate: { type: "string", description: "시작일 YYYY-MM-DD (선택)" },
          endDate: { type: "string", description: "종료일 YYYY-MM-DD (선택)" },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "run_campaign_audit",
      description:
        "캠페인 설정(일정, 예산, 중복명, UTM, URL 형식, 전환 이벤트, 가격 일치, 금칙어) 10종 자동 검수를 실행합니다.",
      parameters: {
        type: "object",
        properties: {
          channel: { type: "string", description: "특정 매체 필터 (선택)" },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "simulate_extra_budget",
      description:
        "추가 예산을 투입할 때 매체별 수확체감 모델 기반 최적 배분안과 예상 성과를 시뮬레이션합니다.",
      parameters: {
        type: "object",
        properties: {
          additionalBudgetKRW: {
            type: "number",
            description: "추가 예산 금액(원), 기본 1000000",
          },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "generate_ops_report",
      description: "현재 데이터 기준으로 일간 또는 주간 광고 운영 보고서를 생성합니다.",
      parameters: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["daily", "weekly", "monthly", "audit"],
          },
        },
      },
    },
  },
];

function measureTool<T>(
  toolName: string,
  args: Record<string, unknown>,
  fn: () => { data: T; summary: string; snippet: unknown }
): { data: T; log: AgentToolCall } {
  const t0 = performance.now();
  const out = fn();
  const executionMs = Math.max(
    0.1,
    Math.round((performance.now() - t0) * 100) / 100
  );
  return {
    data: out.data,
    log: {
      toolName,
      arguments: args,
      executionMs,
      resultSummary: out.summary,
      rawSnippet: out.snippet,
    },
  };
}

function normalizeChannelFilter(raw?: string): AdChannel[] | undefined {
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  if (lower.includes("google") || lower.includes("구글")) return ["Google Ads"];
  if (lower.includes("meta") || lower.includes("메타")) return ["Meta Ads"];
  if (lower.includes("naver") || lower.includes("네이버")) return ["Naver Search"];
  if (lower.includes("kakao") || lower.includes("카카오")) return ["Kakao Moment"];
  return undefined;
}

/**
 * 상위 통합 매체(Meta Ads 등) 하위의 세부 매체/지면(인스타그램, 페이스북 등) 질문 감지
 */
export interface SubChannelQuery {
  label: string;
  parentChannel: AdChannel;
  matchRegex: RegExp;
  subChannel?: DailyAdRecord["subChannel"];
}

export function detectSubChannelQuery(qLower: string): SubChannelQuery | null {
  const rules: SubChannelQuery[] = [
    {
      label: "인스타그램 (Instagram)",
      parentChannel: "Meta Ads",
      matchRegex: /instagram|인스타그램|인스타/i,
      subChannel: "Instagram",
    },
    {
      label: "페이스북 (Facebook)",
      parentChannel: "Meta Ads",
      matchRegex: /facebook|페이스북|페북/i,
      subChannel: "Facebook",
    },
    {
      label: "네이버 블로그/카페",
      parentChannel: "Naver Search",
      matchRegex: /네이버\s*블로그|네이버\s*카페|naver\s*blog/i,
    },
    {
      label: "카카오스토리/다음",
      parentChannel: "Kakao Moment",
      matchRegex: /카카오스토리|kakaostory/i,
    },
  ];
  for (const rule of rules) {
    if (rule.matchRegex.test(qLower)) return rule;
  }
  return null;
}

/**
 * 지원 외 매체(틱톡, 유튜브, 쿠팡, 당근 등) 언급 감지
 */
function detectUnsupportedExternalChannel(qLower: string): string | null {
  const unsupported: Array<[RegExp, string]> = [
    [/tiktok|틱톡/, "TikTok Ads"],
    [/youtube|유튜브/, "YouTube Ads"],
    [/coupang|쿠팡/, "Coupang Ads"],
    [/karrot|당근/, "당근 광고"],
    [/linkedin|링크드인/, "LinkedIn Ads"],
    [/twitter|트위터|\bx\s*광고/, "X (Twitter) Ads"],
    [/amazon|아마존/, "Amazon Ads"],
  ];
  for (const [rx, label] of unsupported) {
    if (rx.test(qLower)) return label;
  }
  return null;
}

/**
 * 질문에서 특정 캠페인명/ID 지목 여부 파싱 및 데이터셋 존재 여부 대조
 */
function detectRequestedCampaign(
  q: string,
  records: DailyAdRecord[]
): { foundId?: string; foundName?: string; notFoundQuery?: string } {
  const uniqueCampaigns = Array.from(
    new Map(records.map((r) => [r.campaignId, r.campaignName])).entries()
  );

  // 1) 질문에 실제 존재하는 캠페인 ID 또는 캠페인명이 직접 포함되어 있는지 먼저 확인
  const qLower = q.toLowerCase();
  for (const [cid, cname] of uniqueCampaigns) {
    if (
      qLower.includes(cid.toLowerCase()) ||
      qLower.includes(cname.toLowerCase())
    ) {
      return { foundId: cid, foundName: cname };
    }
  }

  // 2) 캠페인 ID 패턴(CMP-..., UP-..., CAMP-...)을 지목했으나 데이터셋에 없는 경우
  const idMatch = q.match(/\b((?:CMP|UP|CAMP|AD)[-_][A-Za-z0-9_-]{2,})\b/i);
  if (idMatch) {
    return { notFoundQuery: idMatch[1] };
  }

  // 3) 영문_언더스코어 식별자 형태의 캠페인명 지목(예: Unknown_Winter_Promo)
  const slugMatch = q.match(/\b([A-Za-z0-9가-힣]+_[A-Za-z0-9가-힣_-]+)\b/);
  if (slugMatch) {
    const token = slugMatch[1];
    const matched = uniqueCampaigns.find(([, cname]) =>
      cname.toLowerCase().includes(token.toLowerCase())
    );
    if (matched) return { foundId: matched[0], foundName: matched[1] };
    return { notFoundQuery: token };
  }

  // 4) 따옴표('...', "...") 또는 "[이름] 캠페인"으로 특정 고유 캠페인을 지목한 경우
  const quotedMatch = q.match(/['"‘“]([^'"’”]{2,40})['"’”]\s*캠페인/);
  if (quotedMatch) {
    const token = quotedMatch[1].trim();
    const matched = uniqueCampaigns.find(([, cname]) =>
      cname.toLowerCase().includes(token.toLowerCase())
    );
    if (matched) return { foundId: matched[0], foundName: matched[1] };
    return { notFoundQuery: token };
  }

  const koreanNamedMatch = q.match(
    /([가-힣A-Za-z0-9]{2,20})\s*캠페인(?:의|은|는|이|가|에서|을|를|\s|$)/
  );
  if (koreanNamedMatch) {
    const candidate = koreanNamedMatch[1].trim();
    const genericWords = new Set([
      "좋은",
      "최고",
      "최저",
      "전체",
      "모든",
      "할",
      "다른",
      "해당",
      "특정",
      "신규",
      "기존",
      "비효율",
      "하위",
      "상위",
      "운영",
      "광고",
      "성과",
      "가장",
      "어떤",
      "무슨",
      "효율",
      "있는",
      "없는",
      "줄여야",
      "문제",
      "대상",
      "1위",
    ]);
    const isChannelWord = Boolean(normalizeChannelFilter(candidate));
    if (!genericWords.has(candidate) && !isChannelWord) {
      const matched = uniqueCampaigns.find(([, cname]) =>
        cname.toLowerCase().includes(candidate.toLowerCase())
      );
      if (matched) return { foundId: matched[0], foundName: matched[1] };
      return { notFoundQuery: candidate };
    }
  }

  return {};
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function daysInclusive(startDate: string, endDate: string): number {
  const s = Date.parse(startDate + "T00:00:00Z");
  const e = Date.parse(endDate + "T00:00:00Z");
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 1;
  return Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
}

export interface ParsedDateRange {
  startDate: string;
  endDate: string;
  requestedStartDate: string;
  requestedEndDate: string;
  windowDays: number;
  requestedDays: number;
  isExplicitAbsolute: boolean;
  isRelativeTruncated?: boolean;
  error?: {
    kind: "INVALID_DATE" | "REVERSED_RANGE";
    message: string;
    rawInput?: string;
  };
}

/**
 * 절대 날짜 범위(예: "2026년 11월 1일~10일", "2026-11-01 ~ 2026-11-10", "11월 1일부터 11월 10일")
 * 및 상대 기간("최근 14일", "2주", "한 달")을 파싱하며,
 * 존재하지 않는 달력 날짜와 시작일>종료일 역전 오류를 엄격히 검증합니다.
 */
export function parseDateRangeFromQuestion(
  question: string,
  minDate: string,
  maxDate: string
): ParsedDateRange {
  const defaultYear = Number(maxDate.slice(0, 4)) || 2026;

  // 1) ISO / 점 / 슬래시 날짜 2개: 2026-11-01 ~ 2026-11-10 또는 2026.11.01-2026.11.10
  const isoPair = question.match(
    /(\d{4})[-./](\d{1,2})[-./](\d{1,2})\s*(?:~|-|부터|에서|to)\s*(\d{4})[-./](\d{1,2})[-./](\d{1,2})/i
  );
  if (isoPair) {
    const y1 = Number(isoPair[1]);
    const m1 = Number(isoPair[2]);
    const d1 = Number(isoPair[3]);
    const y2 = Number(isoPair[4]);
    const m2 = Number(isoPair[5]);
    const d2 = Number(isoPair[6]);
    const rawS = `${y1}-${pad2(m1)}-${pad2(d1)}`;
    const rawE = `${y2}-${pad2(m2)}-${pad2(d2)}`;

    if (!isValidCalendarDate(y1, m1, d1) || !isValidCalendarDate(y2, m2, d2)) {
      const invalidStr = !isValidCalendarDate(y1, m1, d1) ? rawS : rawE;
      return {
        startDate: rawS,
        endDate: rawE,
        requestedStartDate: rawS,
        requestedEndDate: rawE,
        windowDays: 0,
        requestedDays: 0,
        isExplicitAbsolute: true,
        error: {
          kind: "INVALID_DATE",
          rawInput: invalidStr,
          message: `존재하지 않는 날짜(**${invalidStr}**)가 입력되었습니다. 달력상 유효한 날짜(예: 2월은 평년 28일, 4·6·9·11월은 30일까지)로 다시 입력해 주세요.`,
        },
      };
    }

    if (rawS > rawE) {
      return {
        startDate: rawS,
        endDate: rawE,
        requestedStartDate: rawS,
        requestedEndDate: rawE,
        windowDays: 0,
        requestedDays: 0,
        isExplicitAbsolute: true,
        error: {
          kind: "REVERSED_RANGE",
          rawInput: `${rawS} ~ ${rawE}`,
          message: `시작일(**${rawS}**)이 종료일(**${rawE}**)보다 늦습니다. 시작일이 종료일보다 앞서거나 같도록 기간을 수정해 주세요.`,
        },
      };
    }

    const span = daysInclusive(rawS, rawE);
    return {
      startDate: rawS,
      endDate: rawE,
      requestedStartDate: rawS,
      requestedEndDate: rawE,
      windowDays: span,
      requestedDays: span,
      isExplicitAbsolute: true,
    };
  }

  // 2) 한글 풀/축약 날짜 범위:
  //    "2026년 11월 1일~10일", "2026년 11월 1일부터 2026년 11월 10일", "11월 1일 ~ 11월 10일", "11월 1일~10일"
  const krRange = question.match(
    /(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일\s*(?:부터|에서)?\s*(?:~|-|까지|부터)?\s*(?:(\d{4})\s*년\s*)?(?:(\d{1,2})\s*월\s*)?(\d{1,2})\s*일/
  );
  if (krRange) {
    const y1 = krRange[1] ? Number(krRange[1]) : defaultYear;
    const m1 = Number(krRange[2]);
    const d1 = Number(krRange[3]);
    const y2 = krRange[4] ? Number(krRange[4]) : y1;
    const m2 = krRange[5] ? Number(krRange[5]) : m1;
    const d2 = Number(krRange[6]);
    const rawS = `${y1}-${pad2(m1)}-${pad2(d1)}`;
    const rawE = `${y2}-${pad2(m2)}-${pad2(d2)}`;

    if (!isValidCalendarDate(y1, m1, d1) || !isValidCalendarDate(y2, m2, d2)) {
      const invalidStr = !isValidCalendarDate(y1, m1, d1)
        ? `${y1}년 ${m1}월 ${d1}일 (${rawS})`
        : `${y2}년 ${m2}월 ${d2}일 (${rawE})`;
      return {
        startDate: rawS,
        endDate: rawE,
        requestedStartDate: rawS,
        requestedEndDate: rawE,
        windowDays: 0,
        requestedDays: 0,
        isExplicitAbsolute: true,
        error: {
          kind: "INVALID_DATE",
          rawInput: invalidStr,
          message: `존재하지 않는 날짜(**${invalidStr}**)가 입력되었습니다. 달력상 유효한 날짜로 다시 입력해 주세요.`,
        },
      };
    }

    if (rawS > rawE) {
      return {
        startDate: rawS,
        endDate: rawE,
        requestedStartDate: rawS,
        requestedEndDate: rawE,
        windowDays: 0,
        requestedDays: 0,
        isExplicitAbsolute: true,
        error: {
          kind: "REVERSED_RANGE",
          rawInput: `${rawS} ~ ${rawE}`,
          message: `시작일(**${rawS}**)이 종료일(**${rawE}**)보다 늦습니다. 시작일이 종료일보다 앞서거나 같도록 기간을 수정해 주세요.`,
        },
      };
    }

    const span = daysInclusive(rawS, rawE);
    return {
      startDate: rawS,
      endDate: rawE,
      requestedStartDate: rawS,
      requestedEndDate: rawE,
      windowDays: span,
      requestedDays: span,
      isExplicitAbsolute: true,
    };
  }

  // 3) 단일 절대 날짜: "2026년 11월 5일" 또는 "2026-11-05"
  const singleIso = question.match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  if (singleIso) {
    const y = Number(singleIso[1]);
    const m = Number(singleIso[2]);
    const d = Number(singleIso[3]);
    const raw = `${y}-${pad2(m)}-${pad2(d)}`;
    if (!isValidCalendarDate(y, m, d)) {
      return {
        startDate: raw,
        endDate: raw,
        requestedStartDate: raw,
        requestedEndDate: raw,
        windowDays: 0,
        requestedDays: 0,
        isExplicitAbsolute: true,
        error: {
          kind: "INVALID_DATE",
          rawInput: raw,
          message: `존재하지 않는 날짜(**${raw}**)가 입력되었습니다. 달력상 유효한 날짜로 다시 입력해 주세요.`,
        },
      };
    }
    return {
      startDate: raw,
      endDate: raw,
      requestedStartDate: raw,
      requestedEndDate: raw,
      windowDays: 1,
      requestedDays: 1,
      isExplicitAbsolute: true,
    };
  }

  const singleKr = question.match(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (singleKr) {
    const y = singleKr[1] ? Number(singleKr[1]) : defaultYear;
    const m = Number(singleKr[2]);
    const d = Number(singleKr[3]);
    const raw = `${y}-${pad2(m)}-${pad2(d)}`;
    if (!isValidCalendarDate(y, m, d)) {
      return {
        startDate: raw,
        endDate: raw,
        requestedStartDate: raw,
        requestedEndDate: raw,
        windowDays: 0,
        requestedDays: 0,
        isExplicitAbsolute: true,
        error: {
          kind: "INVALID_DATE",
          rawInput: `${y}년 ${m}월 ${d}일 (${raw})`,
          message: `존재하지 않는 날짜(**${y}년 ${m}월 ${d}일**)가 입력되었습니다. 달력상 유효한 날짜로 다시 입력해 주세요.`,
        },
      };
    }
    return {
      startDate: raw,
      endDate: raw,
      requestedStartDate: raw,
      requestedEndDate: raw,
      windowDays: 1,
      requestedDays: 1,
      isExplicitAbsolute: true,
    };
  }

  // 4) 상대 기간 파싱 ("최근 14일", "2주", "한 달" 등)
  const qLower = question.toLowerCase();
  let requestedDays = 7;
  const dayMatch = qLower.match(/(\d+)\s*일/);
  if (dayMatch) {
    requestedDays = Math.max(1, Math.min(365, Number(dayMatch[1])));
  } else if (
    qLower.includes("한 달") ||
    qLower.includes("한달") ||
    qLower.includes("월간")
  ) {
    requestedDays = 30;
  } else if (qLower.includes("2주") || qLower.includes("이주")) {
    requestedDays = 14;
  }

  const requestedStart = shiftDate(maxDate, -(requestedDays - 1));
  const isRelativeTruncated = requestedStart < minDate;
  const startDate = isRelativeTruncated ? minDate : requestedStart;
  return {
    startDate,
    endDate: maxDate,
    requestedStartDate: requestedStart,
    requestedEndDate: maxDate,
    windowDays: daysInclusive(startDate, maxDate),
    requestedDays,
    isExplicitAbsolute: false,
    isRelativeTruncated,
  };
}

/**
 * 실제 LLM Function Calling에서 모델이 선택한 도구 이름/인자를 실행하는 통합 디스패처
 */
export function executeAgentToolByName(
  toolName: string,
  rawArgs: Record<string, unknown>,
  ctx: AgentContext
): AgentToolCall {
  const thresholds = ctx.thresholds ?? DEFAULT_ANOMALY_THRESHOLDS;
  const { minDate, maxDate } = getDateBounds(ctx.records);
  const days = Math.max(1, Math.min(90, Number(rawArgs.days) || 7));
  const channels = normalizeChannelFilter(
    typeof rawArgs.channel === "string" ? rawArgs.channel : undefined
  );
  const rawStartArg = typeof rawArgs.startDate === "string" ? rawArgs.startDate : undefined;
  const rawEndArg = typeof rawArgs.endDate === "string" ? rawArgs.endDate : undefined;
  if (rawStartArg && !isValidDateString(rawStartArg)) {
    return measureTool(toolName, rawArgs, () => ({
      data: null,
      summary: `오류: 존재하지 않는 시작일('${rawStartArg}')이 입력되었습니다.`,
      snippet: { error: "INVALID_DATE", startDate: rawStartArg },
    })).log;
  }
  if (rawEndArg && !isValidDateString(rawEndArg)) {
    return measureTool(toolName, rawArgs, () => ({
      data: null,
      summary: `오류: 존재하지 않는 종료일('${rawEndArg}')이 입력되었습니다.`,
      snippet: { error: "INVALID_DATE", endDate: rawEndArg },
    })).log;
  }

  const startDate =
    rawStartArg
      ? rawStartArg
      : shiftDate(maxDate, -(days - 1)) < minDate
        ? minDate
        : shiftDate(maxDate, -(days - 1));
  const endDate = rawEndArg ? rawEndArg : maxDate;
  if (startDate > endDate) {
    return measureTool(toolName, rawArgs, () => ({
      data: null,
      summary: `오류: 시작일(${startDate})이 종료일(${endDate})보다 늦습니다.`,
      snippet: { error: "REVERSED_RANGE", startDate, endDate },
    })).log;
  }
  const span = daysInclusive(startDate, endDate);
  const prevEnd = shiftDate(startDate, -1);
  const prevStart = shiftDate(prevEnd, -(span - 1));

  if (toolName === "compare_periods") {
    return measureTool(
      toolName,
      { startDate, endDate, channel: channels?.[0] ?? "ALL" },
      () => {
        const curRec = filterRecords(ctx.records, {
          startDate,
          endDate,
          channels,
        });
        const prevRec = filterRecords(ctx.records, {
          startDate: prevStart,
          endDate: prevEnd,
          channels,
        });
        const coverage = evaluatePeriodComparisonCoverage({
          currentRecords: curRec,
          previousRecords: prevRec,
          currentStart: startDate,
          currentEnd: endDate,
          previousStart: prevStart,
          previousEnd: prevEnd,
        });
        const cur = calculateMetrics(curRec);
        const prev = calculateMetrics(prevRec);
        const comparable = coverage.comparable;
        const roasPct = comparable
          ? computePercentChange(cur.roas, prev.roas)
          : null;
        const cpaPct = comparable
          ? computePercentChange(cur.cpa, prev.cpa)
          : null;
        return {
          data: {
            cur,
            prev,
            comparable,
            curDays: coverage.currentObservedDays,
            prevDays: coverage.previousObservedDays,
            incomparableReason: coverage.reason,
          },
          summary: comparable
            ? `${startDate}~${endDate} ROAS ${cur.roas ?? "—"}%(전기 대비 ${roasPct ?? "—"}%), CPA ${formatKRW(cur.cpa)}(${cpaPct ?? "—"}%)`
            : `${startDate}~${endDate} ROAS ${cur.roas ?? "—"}%, CPA ${formatKRW(cur.cpa)} — 증감률 N/A (${coverage.reason})`,
          snippet: {
            currentRange: `${startDate}..${endDate}`,
            previousRange: `${prevStart}..${prevEnd}`,
            comparable,
            incomparableReason: coverage.reason,
            expectedDays: coverage.expectedDays,
            currentDays: coverage.currentObservedDays,
            previousDays: coverage.previousObservedDays,
            current: {
              spend: cur.spend,
              revenue: cur.revenue,
              roas: cur.roas,
              cpa: cur.cpa,
              conversions: cur.conversions,
              ga4ConversionsStatus: cur.ga4ConversionsStatus,
              ga4RevenueStatus: cur.ga4RevenueStatus,
              ga4DiscrepancyPct: cur.ga4DiscrepancyPct,
            },
          },
        };
      }
    ).log;
  }

  if (toolName === "get_campaign_performance") {
    return measureTool(
      toolName,
      { startDate, endDate, channel: channels?.[0] ?? "ALL" },
      () => {
        const scoped = filterRecords(ctx.records, {
          startDate,
          endDate,
          channels,
        });
        const list = aggregateByCampaign(scoped);
        return {
          data: list,
          summary: `${list.length}개 캠페인 집계 완료 (최고 ROAS: ${list[0]?.campaignName ?? "없음"} ${list[0]?.roas ?? "—"}%)`,
          snippet: list.slice(0, 8).map((c) => ({
            campaignId: c.campaignId,
            campaignName: c.campaignName,
            channel: c.channel,
            spend: c.spend,
            revenue: c.revenue,
            roas: c.roas,
            targetRoas: c.targetRoas,
            cpa: c.cpa,
            conversions: c.conversions,
            ga4Conversions: c.ga4Conversions,
            budgetUtilizationPct: c.budgetUtilizationPct,
          })),
        };
      }
    ).log;
  }

  if (toolName === "get_detected_anomalies") {
    return measureTool(toolName, { channel: channels?.[0] ?? "ALL" }, () => {
      const all = detectAnomalies(ctx.records, thresholds, {
        model: "ewma-hybrid-v2",
      });
      const filtered = channels
        ? all.filter((a) => channels.includes(a.channel))
        : all;
      return {
        data: filtered,
        summary: `이상 징후 ${filtered.length}건 (Critical ${filtered.filter((a) => a.severity === "critical").length}건)`,
        snippet: filtered.slice(0, 8).map((a) => ({
          date: a.detectedAt,
          channel: a.channel,
          campaignName: a.campaignName,
          type: a.type,
          severity: a.severity,
          metric: a.metricName,
          changePct: a.changePct,
          evidence: a.evidence,
        })),
      };
    }).log;
  }

  if (toolName === "calculate_kpi_breakdown") {
    return measureTool(toolName, { startDate, endDate }, () => {
      const scoped = filterRecords(ctx.records, { startDate, endDate });
      const ch = aggregateByChannel(scoped);
      return {
        data: ch,
        summary: `${ch.length}개 매체 KPI 및 GA4 괴리율 산출 완료`,
        snippet: ch.map((c) => ({
          channel: c.channel,
          spend: c.spend,
          revenue: c.revenue,
          roas: c.roas,
          cpa: c.cpa,
          ctr: c.ctr,
          cvr: c.cvr,
          ga4ConversionsStatus: c.ga4ConversionsStatus,
          ga4RevenueStatus: c.ga4RevenueStatus,
          ga4DiscrepancyPct: c.ga4DiscrepancyPct,
        })),
      };
    }).log;
  }

  if (toolName === "compare_creatives") {
    return measureTool(toolName, { startDate, endDate }, () => {
      const scoped = filterRecords(ctx.records, { startDate, endDate });
      const list = aggregateByCreative(scoped);
      return {
        data: list,
        summary: `${list.length}개 소재 성과 비교 완료`,
        snippet: list.slice(0, 6).map((cr) => ({
          creativeName: cr.creativeName,
          channel: cr.channel,
          format: cr.creativeFormat,
          spend: cr.spend,
          roas: cr.roas,
          ctr: cr.ctr,
          conversions: cr.conversions,
        })),
      };
    }).log;
  }

  if (toolName === "run_campaign_audit") {
    return measureTool(toolName, { channel: channels?.[0] ?? "ALL" }, () => {
      const scopedCampaigns = channels
        ? ctx.campaigns.filter((c) => channels.includes(c.channel))
        : ctx.campaigns;
      const audit = auditCampaignSettings(scopedCampaigns);
      return {
        data: audit,
        summary: `${audit.totalCampaigns}개 캠페인 검수: 오류 ${audit.errorCount}건, 경고 ${audit.warningCount}건`,
        snippet: audit.issues
          .filter((i) => i.severity !== "pass")
          .slice(0, 8)
          .map((i) => ({
            campaignName: i.campaignName,
            ruleName: i.ruleName,
            severity: i.severity,
            detail: i.detail,
          })),
      };
    }).log;
  }

  if (toolName === "simulate_extra_budget") {
    const addAmt = Math.max(
      100000,
      Number(rawArgs.additionalBudgetKRW) || 1000000
    );
    return measureTool(toolName, { additionalBudgetKRW: addAmt }, () => {
      const scoped = filterRecords(ctx.records, { startDate, endDate });
      const curTotal = scoped.reduce((a, r) => a + r.spend, 0);
      const proposed = optimizeBudgetProposal(scoped, curTotal + addAmt);
      const sim = simulateBudgetAllocation(scoped, proposed);
      return {
        data: sim,
        summary: `추가 ${formatKRW(addAmt)} 시뮬레이션: 예상 전환 +${sim.totalProjectedConversions - sim.totalBaselineConversions}건, 예상 ROAS ${sim.projectedRoas ?? "—"}%`,
        snippet: {
          notice: sim.isSimulationNotice,
          channels: sim.channels.map((c) => ({
            channel: c.channel,
            currentBudget: c.currentBudget,
            proposedBudget: c.proposedBudget,
            projectedRoas: c.projectedRoas,
          })),
        },
      };
    }).log;
  }

  const rptType =
    rawArgs.type === "weekly" ||
    rawArgs.type === "monthly" ||
    rawArgs.type === "audit"
      ? rawArgs.type
      : "daily";
  return measureTool("generate_ops_report", { type: rptType }, () => {
    const anomalies = detectAnomalies(ctx.records, thresholds, {
      model: "ewma-hybrid-v2",
    });
    const audit = auditCampaignSettings(ctx.campaigns);
    const rpt = generateReport({
      type: rptType,
      records: ctx.records,
      anomalies,
      auditSummary: audit,
      dataSourceMode: ctx.dataSourceMode,
    });
    return {
      data: rpt,
      summary: `${rpt.title} 생성 완료`,
      snippet: {
        reportId: rpt.id,
        executiveSummary: rpt.executiveSummary,
        kpi: rpt.kpiSnapshot,
      },
    };
  }).log;
}

/**
 * 완전 데이터-구동 결정론적 분석 에이전트 엔진 (v2.2 출시 전 안정화)
 * - 절대 날짜 범위(2026년 11월 1일~10일 등) 정확 파싱 및 미존재 기간 안내
 * - 존재하지 않는 캠페인/매체 질문 시 전체 데이터 대체 금지 및 미존재 명시 안내
 * - 이전 비교 기간 데이터 누락/부족 시 변화율 산출 차단 및 한계 명시
 */
export function runAgentWithTools(
  question: string,
  ctx: AgentContext
): DeterministicAgentOutput {
  const q = question.trim();
  const qLower = q.toLowerCase();
  const thresholds = ctx.thresholds ?? DEFAULT_ANOMALY_THRESHOLDS;
  const { minDate, maxDate } = getDateBounds(ctx.records);

  const toolCalls: AgentToolCall[] = [];
  const verifiedFacts: string[] = [];
  const dataInferences: string[] = [];
  const hypothesesToVerify: string[] = [];
  const proposals: AgentActionProposal[] = [];

  if (ctx.records.length === 0) {
    const emptyDatasetLog = measureTool(
      "validate_dataset",
      { recordCount: 0 },
      () => ({
        data: null,
        summary: "현재 로드된 광고 데이터가 0건입니다.",
        snippet: { recordCount: 0 },
      })
    );
    toolCalls.push(emptyDatasetLog.log);
    return {
      answer:
        "현재 로드된 광고 데이터가 없어 분석을 수행할 수 없습니다. Data Sources 메뉴에서 DEMO 데이터를 복원하거나 CSV/Excel 파일을 업로드해 주세요.",
      toolCalls,
      sections: {
        verifiedFacts: ["현재 로드된 레코드 수: 0건"],
        dataInferences: ["데이터가 비어 있어 성과 지표를 산출할 수 없습니다."],
        hypothesesToVerify: ["유효한 광고 데이터셋을 로드한 뒤 다시 질문해 주세요."],
      },
      proposals: [],
    };
  }

  const availableChannels = Array.from(
    new Set(ctx.records.map((r) => r.channel))
  );
  const availableCampaignNames = Array.from(
    new Set(ctx.records.map((r) => r.campaignName))
  );

  // 0-0) 날짜 유효성(존재하지 않는 날짜) 및 시작일·종료일 순서 선검증
  const range = parseDateRangeFromQuestion(q, minDate, maxDate);
  if (range.error) {
    const dateErrLog = measureTool(
      "validate_date_range",
      {
        errorKind: range.error.kind,
        rawInput: range.error.rawInput,
        availableRange: `${minDate}..${maxDate}`,
      },
      () => ({
        data: null,
        summary:
          range.error!.kind === "INVALID_DATE"
            ? `존재하지 않는 날짜 입력 오류 (${range.error!.rawInput})`
            : `시작일·종료일 순서 역전 오류 (${range.error!.rawInput})`,
        snippet: {
          errorKind: range.error!.kind,
          rawInput: range.error!.rawInput,
          availableRange: `${minDate}..${maxDate}`,
        },
      })
    );
    toolCalls.push(dateErrLog.log);
    return {
      answer: `${range.error.message} 현재 데이터 보유 기간은 **${minDate}~${maxDate}**입니다.`,
      toolCalls,
      sections: {
        verifiedFacts: [
          `입력 날짜 검증 오류 유형: ${range.error.kind === "INVALID_DATE" ? "존재하지 않는 날짜" : "시작일이 종료일보다 늦음"}`,
          `입력값: ${range.error.rawInput ?? "확인 불가"}`,
          `현재 데이터셋 보유 기간: ${minDate}~${maxDate}`,
        ],
        dataInferences: [
          "유효하지 않거나 순서가 잘못된 기간 입력이므로 임의 기간으로 대체 분석하지 않고 중단했습니다.",
        ],
        hypothesesToVerify: [
          `보유 기간(${minDate}~${maxDate}) 내 유효한 시작일·종료일 순서로 다시 질문해 주세요.`,
        ],
      },
      proposals: [],
    };
  }

  // 0-A) 세부 매체(인스타그램, 페이스북 등) 질문 처리 및 데이터 부재 시 임의 분석 방지
  const subChannelQuery = detectSubChannelQuery(qLower);
  let subChannelMatchedRecords: DailyAdRecord[] | null = null;
  let subChannelNotice: string | null = null;

  if (subChannelQuery) {
    const matched = ctx.records.filter(
      (r) =>
        r.channel === subChannelQuery.parentChannel &&
        subChannelQuery.subChannel !== undefined &&
        r.subChannel === subChannelQuery.subChannel
    );
    if (matched.length === 0) {
      const subLookupLog = measureTool(
        "validate_entity_scope",
        {
          requestedSubChannel: subChannelQuery.label,
          parentChannel: subChannelQuery.parentChannel,
        },
        () => ({
          data: null,
          summary: `'${subChannelQuery.label}' 세부 매체 분리 데이터 없음 (상위 통합 채널: ${subChannelQuery.parentChannel})`,
          snippet: {
            requestedSubChannel: subChannelQuery.label,
            parentChannel: subChannelQuery.parentChannel,
            availableChannels,
            matchedRecords: 0,
          },
        })
      );
      toolCalls.push(subLookupLog.log);
      return {
        answer: `요청하신 **${subChannelQuery.label}** 세부 매체 데이터가 현재 데이터셋에 분리되어 있지 않습니다. 현재 데이터는 상위 통합 채널(**${subChannelQuery.parentChannel}**) 단위로만 집계되어 있어 세부 매체 성과를 임의로 추정·제공하지 않습니다. 상위 채널 기준 분석을 원하시면 '**${subChannelQuery.parentChannel} 성과 분석해줘**'로 질문하거나, 세부 매체가 구분된 데이터를 업로드해 주세요.`,
        toolCalls,
        sections: {
          verifiedFacts: [
            `요청 세부 매체 '${subChannelQuery.label}' 일치 레코드 수: 0건`,
            `현재 데이터셋 집계 단위(상위 매체): ${availableChannels.join(", ")}`,
          ],
          dataInferences: [
            `${subChannelQuery.parentChannel} 통합 수치나 전체 합계를 ${subChannelQuery.label} 단독 성과로 대체하면 왜곡이 발생하므로 분석을 중단했습니다.`,
          ],
          hypothesesToVerify: [
            `상위 통합 채널 '${subChannelQuery.parentChannel}' 단위로 질의하거나, channel 또는 sub_channel 컬럼에 세부 매체가 명시된 CSV/Excel 파일을 업로드해 주세요.`,
          ],
        },
        proposals: [],
      };
    }
    subChannelMatchedRecords = matched;
    subChannelNotice = `명시적으로 확인된 ${subChannelQuery.label} 세부 매체 ${matched.length.toLocaleString()}행을 분석 대상으로 선택했습니다. 캠페인·소재명만으로 매체를 추정하지 않습니다.`;
  }

  // 0-B) 존재하지 않는 외부 매체(틱톡, 유튜브 등) 또는 현재 데이터셋에 없는 매체 요청 차단
  const unsupportedExtChannel = detectUnsupportedExternalChannel(qLower);
  if (unsupportedExtChannel) {
    const lookupLog = measureTool(
      "validate_entity_scope",
      { requestedChannel: unsupportedExtChannel },
      () => ({
        data: null,
        summary: `'${unsupportedExtChannel}' 매체 데이터 없음 (보유 매체: ${availableChannels.join(", ")})`,
        snippet: { requested: unsupportedExtChannel, availableChannels },
      })
    );
    toolCalls.push(lookupLog.log);
    return {
      answer: `요청하신 **${unsupportedExtChannel}** 매체 데이터를 현재 데이터셋에서 찾을 수 없습니다. 전체 데이터로 대체 분석하지 않고 중단합니다. 현재 분석 가능한 매체는 **${availableChannels.join(", ")}**입니다.`,
      toolCalls,
      sections: {
        verifiedFacts: [
          `요청 매체 '${unsupportedExtChannel}'의 레코드 건수: 0건`,
          `현재 로드된 보유 매체: ${availableChannels.join(", ")}`,
        ],
        dataInferences: [
          "해당 매체 데이터가 없으므로 성과 집계 및 원인 분석을 수행할 수 없습니다.",
        ],
        hypothesesToVerify: [
          "Data Sources 메뉴에서 해당 매체가 포함된 CSV/Excel 파일을 업로드한 뒤 다시 질문해 주세요.",
        ],
      },
      proposals: [],
    };
  }

  const mentionedChannel = subChannelQuery
    ? subChannelQuery.parentChannel
    : normalizeChannelFilter(qLower)?.[0];
  if (mentionedChannel && !availableChannels.includes(mentionedChannel)) {
    const lookupLog = measureTool(
      "validate_entity_scope",
      { requestedChannel: mentionedChannel },
      () => ({
        data: null,
        summary: `'${mentionedChannel}' 매체가 현재 데이터셋에 없음`,
        snippet: { requested: mentionedChannel, availableChannels },
      })
    );
    toolCalls.push(lookupLog.log);
    return {
      answer: `요청하신 **${mentionedChannel}** 매체 데이터를 현재 데이터셋에서 찾을 수 없습니다. 현재 분석 가능한 매체는 **${availableChannels.join(", ")}**입니다.`,
      toolCalls,
      sections: {
        verifiedFacts: [
          `요청 매체 '${mentionedChannel}'의 레코드 건수: 0건`,
          `현재 보유 매체: ${availableChannels.join(", ")}`,
        ],
        dataInferences: [
          "요청 매체가 현재 데이터셋에 존재하지 않아 전체 합계로 대체 반환하지 않습니다.",
        ],
        hypothesesToVerify: [
          "업로드한 파일의 channel 컬럼 값 또는 필터 범위를 확인해 주세요.",
        ],
      },
      proposals: [],
    };
  }

  // 0-C) 존재하지 않는 캠페인명/ID 지목 차단 (세부 매체 질의가 아닌 경우)
  const campaignEntity = subChannelQuery
    ? {}
    : detectRequestedCampaign(q, ctx.records);
  if (campaignEntity.notFoundQuery) {
    const lookupLog = measureTool(
      "validate_entity_scope",
      { requestedCampaign: campaignEntity.notFoundQuery },
      () => ({
        data: null,
        summary: `'${campaignEntity.notFoundQuery}' 캠페인을 현재 데이터셋에서 찾을 수 없음`,
        snippet: {
          requested: campaignEntity.notFoundQuery,
          availableCampaigns: availableCampaignNames.slice(0, 10),
        },
      })
    );
    toolCalls.push(lookupLog.log);
    return {
      answer: `요청하신 캠페인 **'${campaignEntity.notFoundQuery}'**을(를) 현재 데이터셋에서 찾을 수 없습니다. 전체 캠페인 데이터로 임의 대체하지 않습니다. 현재 보유 캠페인: ${availableCampaignNames.slice(0, 6).join(", ")}${availableCampaignNames.length > 6 ? ` 외 ${availableCampaignNames.length - 6}개` : ""}`,
      toolCalls,
      sections: {
        verifiedFacts: [
          `요청 캠페인 '${campaignEntity.notFoundQuery}' 일치 레코드: 0건`,
          `현재 보유 캠페인 수: ${availableCampaignNames.length}개`,
        ],
        dataInferences: [
          "정확한 캠페인명 또는 캠페인 ID가 일치하지 않아 개별 분석을 수행할 수 없습니다.",
        ],
        hypothesesToVerify: [
          "Campaigns 메뉴에서 정확한 캠페인명을 확인한 뒤 다시 질문해 주세요.",
        ],
      },
      proposals: [],
    };
  }

  // 1) 요청 분석 기간 vs 실제 데이터 보유 기간 일치 여부 검증
  const baseRecords = subChannelMatchedRecords ?? ctx.records;
  const startDate = range.startDate;
  const endDate = range.endDate;
  const prevEnd = shiftDate(startDate, -1);
  const prevStart = shiftDate(prevEnd, -(range.windowDays - 1));

  const scopedRangeRecords = filterRecords(baseRecords, {
    startDate,
    endDate,
    channels: mentionedChannel ? [mentionedChannel] : undefined,
    campaignId: campaignEntity.foundId,
  });

  if (scopedRangeRecords.length === 0) {
    const emptyLog = measureTool(
      "compare_periods",
      { currentRange: `${startDate}..${endDate}`, availableRange: `${minDate}..${maxDate}` },
      () => ({
        data: null,
        summary: `지정 기간(${startDate}~${endDate}) 데이터 0건 (보유 기간: ${minDate}~${maxDate})`,
        snippet: { startDate, endDate, availableRange: `${minDate}..${maxDate}` },
      })
    );
    toolCalls.push(emptyLog.log);
    return {
      answer: `지정하신 기간(**${startDate}~${endDate}**)에 해당하는 광고 데이터를 찾을 수 없습니다. 현재 로드된 데이터의 보유 기간은 **${minDate}~${maxDate}**입니다.`,
      toolCalls,
      sections: {
        verifiedFacts: [
          `조회 요청 기간 ${startDate}~${endDate} 레코드 수: 0건`,
          `현재 데이터셋 보유 기간: ${minDate}~${maxDate}`,
        ],
        dataInferences: [
          "요청 기간이 보유 데이터 범위를 벗어나 성과 지표를 계산할 수 없습니다.",
        ],
        hypothesesToVerify: [
          `보유 기간(${minDate}~${maxDate}) 내 날짜로 다시 질의하거나 해당 기간 CSV를 업로드해 주세요.`,
        ],
      },
      proposals: [],
    };
  }

  // 실제 관측 일자 범위 및 부분 보유/누락 여부 계산
  const observedDateBounds = getDateBounds(scopedRangeRecords);
  const observedDays = new Set(scopedRangeRecords.map((r) => r.date)).size;
  const isRangePartiallyOutside =
    range.requestedStartDate < minDate || range.requestedEndDate > maxDate;
  const hasMissingDaysInRange = observedDays < range.requestedDays;

  let coverageNotice: string | null = null;
  if (isRangePartiallyOutside) {
    coverageNotice = `요청 기간(${range.requestedStartDate}~${range.requestedEndDate}, ${range.requestedDays}일)이 데이터 보유 기간(${minDate}~${maxDate})과 일부 불일치하여, 실제 보유 구간인 ${observedDateBounds.minDate}~${observedDateBounds.maxDate}(${observedDays}/${range.requestedDays}일) 기준으로만 집계했습니다.`;
  } else if (hasMissingDaysInRange) {
    coverageNotice = `요청 기간(${startDate}~${endDate}, ${range.requestedDays}일) 중 실제 데이터가 존재하는 일자는 ${observedDays}일(${range.requestedDays - observedDays}일 누락)이며, 누락 일자는 추정하지 않고 실측 데이터 기준으로만 집계했습니다.`;
  }

  const effectiveRangeLabel =
    isRangePartiallyOutside
      ? `${observedDateBounds.minDate}~${observedDateBounds.maxDate}`
      : `${startDate}~${endDate}`;

  // 공통 도구 1: 기간 비교 (요청 전체 달력 날짜 범위 충족 여부 정밀 검증!)
  const periodComp = measureTool(
    "compare_periods",
    {
      requestedRange: `${range.requestedStartDate}..${range.requestedEndDate}`,
      currentRange: `${observedDateBounds.minDate}..${observedDateBounds.maxDate}`,
      previousRange: `${prevStart}..${prevEnd}`,
      channel: subChannelQuery ? subChannelQuery.label : (mentionedChannel ?? "ALL"),
      campaign: campaignEntity.foundName ?? "ALL",
    },
    () => {
      const curRec = scopedRangeRecords;
      const prevRec = filterRecords(baseRecords, {
        startDate: prevStart,
        endDate: prevEnd,
        channels: mentionedChannel ? [mentionedChannel] : undefined,
        campaignId: campaignEntity.foundId,
      });
      const coverage = evaluatePeriodComparisonCoverage({
        currentRecords: curRec,
        previousRecords: prevRec,
        currentStart: range.requestedStartDate,
        currentEnd: range.requestedEndDate,
        previousStart: shiftDate(range.requestedStartDate, -range.requestedDays),
        previousEnd: shiftDate(range.requestedStartDate, -1),
      });
      const curDays = coverage.currentObservedDays;
      const prevDays = coverage.previousObservedDays;
      const cur = calculateMetrics(curRec);
      const prev = calculateMetrics(prevRec);

      const comparisonStatus = coverage.status;
      const isComparable = coverage.comparable;
      const diff = {
        cur,
        prev,
        curDays,
        prevDays,
        expectedDays: coverage.expectedDays,
        comparisonStatus,
        incomparableReason: coverage.reason,
        isComparable,
        spendPct: isComparable
          ? computePercentChange(cur.spend, prev.spend)
          : null,
        revenuePct: isComparable
          ? computePercentChange(cur.revenue, prev.revenue)
          : null,
        roasPct: isComparable
          ? computePercentChange(cur.roas, prev.roas)
          : null,
        cpaPct: isComparable ? computePercentChange(cur.cpa, prev.cpa) : null,
        convPct: isComparable
          ? computePercentChange(cur.conversions, prev.conversions)
          : null,
      };
      return {
        data: diff,
        summary: isComparable
          ? `${startDate}~${endDate}(${curDays}일) ROAS ${cur.roas ?? "—"}%(전기 대비 ${diff.roasPct ?? "—"}%), CPA ${formatKRW(cur.cpa)}(${diff.cpaPct ?? "—"}%)`
          : `${startDate}~${endDate}(${curDays}/${coverage.expectedDays}일) ROAS ${cur.roas ?? "—"}%, CPA ${formatKRW(cur.cpa)} — 전기 대비 증감률 N/A (${coverage.reason})`,
        snippet: {
          currentRange: `${range.requestedStartDate}..${range.requestedEndDate}`,
          previousRange: `${shiftDate(range.requestedStartDate, -range.requestedDays)}..${shiftDate(range.requestedStartDate, -1)}`,
          comparisonStatus,
          incomparableReason: coverage.reason,
          expectedDays: coverage.expectedDays,
          currentDays: curDays,
          previousDays: prevDays,
          current: {
            spend: cur.spend,
            revenue: cur.revenue,
            roas: cur.roas,
            cpa: cur.cpa,
            conversions: cur.conversions,
            ga4ConversionsStatus: cur.ga4ConversionsStatus,
            ga4RevenueStatus: cur.ga4RevenueStatus,
            ga4DiscrepancyPct: cur.ga4DiscrepancyPct,
          },
          previous: isComparable
            ? {
                spend: prev.spend,
                revenue: prev.revenue,
                roas: prev.roas,
                cpa: prev.cpa,
                conversions: prev.conversions,
              }
            : null,
        },
      };
    }
  );
  toolCalls.push(periodComp.log);

  // 공통 도구 2: 캠페인별 성과 조회 (지정된 날짜 범위 그대로 반영!)
  const campaignPerf = measureTool(
    "get_campaign_performance",
    { range: `${startDate}..${endDate}`, sortBy: "roas_desc" },
    () => {
      const list = aggregateByCampaign(scopedRangeRecords);
      return {
        data: list,
        summary: `${list.length}개 캠페인 집계 (${startDate}~${endDate}, 최고 ROAS: ${list[0]?.campaignName ?? "없음"} ${list[0]?.roas ?? "—"}%)`,
        snippet: list.slice(0, 6).map((c) => ({
          campaign: c.campaignName,
          channel: c.channel,
          spend: c.spend,
          roas: c.roas,
          cpa: c.cpa,
          conversions: c.conversions,
        })),
      };
    }
  );
  toolCalls.push(campaignPerf.log);

  // 공통 도구 3: 이상 탐지 조회 (실제 운영 EWMA-Hybrid v2 모델 사용)
  const anomalyCheck = measureTool(
    "get_detected_anomalies",
    { range: `${startDate}..${endDate}`, model: "ewma-hybrid-v2" },
    () => {
      const allFound = detectAnomalies(baseRecords, thresholds, {
        evaluationWindowDays: Math.max(7, daysInclusive(startDate, maxDate)),
        model: "ewma-hybrid-v2",
      });
      const inRange = allFound.filter((a) => {
        if (a.detectedAt < startDate || a.detectedAt > endDate) return false;
        if (mentionedChannel && a.channel !== mentionedChannel) return false;
        if (campaignEntity.foundId && a.campaignId !== campaignEntity.foundId)
          return false;
        return true;
      });
      return {
        data: inRange,
        summary: `${startDate}~${endDate} 이상 징후 ${inRange.length}건 (Critical ${inRange.filter((a) => a.severity === "critical").length}건)`,
        snippet: inRange.slice(0, 6).map((a) => ({
          date: a.detectedAt,
          campaign: a.campaignName,
          type: a.type,
          severity: a.severity,
          changePct: a.changePct,
        })),
      };
    }
  );
  toolCalls.push(anomalyCheck.log);

  const anomalies = anomalyCheck.data;
  const campaigns = campaignPerf.data;
  const diff = periodComp.data;

  // 이전 비교 기간 누락 시 공통 안내 문구 생성
  const comparisonLimitNotice = diff.incomparableReason;

  const isBudgetQuery =
    /\d+\s*만/.test(qLower) ||
    qLower.includes("예산") ||
    qLower.includes("배분") ||
    qLower.includes("증액") ||
    qLower.includes("추가");
  const isReportQuery = qLower.includes("보고서") || qLower.includes("리포트");
  const isReduceQuery =
    qLower.includes("줄여") ||
    qLower.includes("축소") ||
    qLower.includes("비효율") ||
    qLower.includes("중지");
  const isBestQuery =
    qLower.includes("가장 성과가 좋은") ||
    qLower.includes("최고") ||
    qLower.includes("잘 나오는") ||
    qLower.includes("1위");
  const isCreativeQuery =
    qLower.includes("소재") || qLower.includes("크리에이티브");

  const trackingZeroCampaignIds = new Set(
    anomalies
      .filter((a) => a.type === "CONVERSION_DROP_ZERO")
      .map((a) => a.campaignId)
  );

  let answer = "";

  // 특정 실존 캠페인 단일 분석
  if (campaignEntity.foundId && campaignEntity.foundName) {
    const campName = campaignEntity.foundName;
    const roasDeltaText = diff.isComparable
      ? `(전기 대비 ${diff.roasPct !== null ? `${diff.roasPct > 0 ? "+" : ""}${diff.roasPct}%` : "N/A"})`
      : `(전기 비교 데이터 부족: ${diff.prevDays}/${diff.curDays}일)`;

    verifiedFacts.push(
      `캠페인 '${campName}' (${startDate}~${endDate}): 광고비 ${formatKRW(diff.cur.spend)}, 매출 ${formatKRW(diff.cur.revenue)}, ROAS ${diff.cur.roas ?? "—"}%, CPA ${formatKRW(diff.cur.cpa)}, 전환 ${diff.cur.conversions}건`
    );
    if (comparisonLimitNotice) verifiedFacts.push(comparisonLimitNotice);
    dataInferences.push(
      anomalies.length > 0
        ? `해당 기간 '${campName}'에서 ${anomalies.length}건의 이상 징후(${anomalies[0].metricName})가 탐지되었습니다.`
        : `해당 기간 '${campName}'에서 임계치 초과 이상 징후는 탐지되지 않았습니다.`
    );
    hypothesesToVerify.push(
      "소재 피로도 및 랜딩페이지 전환율 추이를 함께 확인하여 예산 증감 여부를 검토하세요."
    );
    answer = `**${campName}** 캠페인의 **${startDate}~${endDate}** 분석 결과, 총 광고비 **${formatKRW(diff.cur.spend)}**, 매출 **${formatKRW(diff.cur.revenue)}**, ROAS **${diff.cur.roas ?? "—"}%**${roasDeltaText}, CPA **${formatKRW(diff.cur.cpa)}**입니다.${comparisonLimitNotice ? ` ※ ${comparisonLimitNotice}` : ""}`;
  }
  // 1) 추가 예산 배분 질의
  else if (isBudgetQuery) {
    const extraMatch = q.match(/(\d+)\s*만/);
    const extraBudget = extraMatch ? Number(extraMatch[1]) * 10000 : 1000000;
    const simResult = measureTool(
      "simulate_extra_budget",
      { additionalBudgetKRW: extraBudget, basisRange: `${startDate}..${endDate}` },
      () => {
        const curTotal = scopedRangeRecords.reduce((a, r) => a + r.spend, 0);
        const proposed = optimizeBudgetProposal(
          scopedRangeRecords,
          curTotal + extraBudget
        );
        const sim = simulateBudgetAllocation(scopedRangeRecords, proposed);
        return {
          data: sim,
          summary: `추가 ${formatKRW(extraBudget)} 배분 시 예상 전환 +${sim.totalProjectedConversions - sim.totalBaselineConversions}건, 예상 ROAS ${sim.projectedRoas ?? "—"}%`,
          snippet: sim.channels.map((c) => ({
            channel: c.channel,
            delta: c.proposedBudget - c.currentBudget,
            projectedRoas: c.projectedRoas,
          })),
        };
      }
    );
    toolCalls.push(simResult.log);

    const sim = simResult.data;
    const sortedCh = [...sim.channels].sort(
      (a, b) =>
        b.proposedBudget - b.currentBudget - (a.proposedBudget - a.currentBudget)
    );

    verifiedFacts.push(
      `기준 기간(${startDate}~${endDate}) 총 집행 광고비는 ${formatKRW(sim.totalCurrentBudget)}, 통합 ROAS는 ${sim.baselineRoas ?? "—"}%입니다.`
    );
    for (const ch of sortedCh) {
      const delta = ch.proposedBudget - ch.currentBudget;
      verifiedFacts.push(
        `${ch.channel}: 기존 ${formatKRW(ch.currentBudget)} (ROAS ${ch.baselineRoas ?? "—"}%) → 제안 ${formatKRW(ch.proposedBudget)} (${delta >= 0 ? "+" : ""}${formatKRW(delta)})`
      );
    }
    dataInferences.push(
      `수확체감 모델 적용 시 추가 ${formatKRW(extraBudget)} 투입으로 예상 전환 ${sim.totalProjectedConversions - sim.totalBaselineConversions}건, 예상 매출 ${formatKRW(sim.totalProjectedRevenue - sim.totalBaselineRevenue)} 증가가 추정됩니다.`
    );
    hypothesesToVerify.push(
      "본 수치는 과거 데이터 기반 단순 시뮬레이션이며 실제 광고 집행 성과를 보장하지 않습니다."
    );

    const topCh = sortedCh[0];
    if (topCh) {
      proposals.push({
        id: `PROP-BUDGET-${Date.now()}`,
        title: `${topCh.channel} 중심 추가 예산 ${formatKRW(extraBudget)} 배분안`,
        channel: topCh.channel,
        campaignName: `${topCh.channel} 고효율 캠페인군`,
        proposedChange: `제약 범위 내 ${topCh.channel} 우선 증액 (+${formatKRW(Math.max(0, topCh.proposedBudget - topCh.currentBudget))})`,
        expectedImpact: `예상 통합 ROAS ${sim.projectedRoas ?? "—"}% · 추가 전환 약 ${sim.totalProjectedConversions - sim.totalBaselineConversions}건 (시뮬레이션 추정)`,
        requiresApproval: true,
        approvalStatus: "pending",
      });
    }

    answer = `추가 예산 ${formatKRW(extraBudget)} 배분 시뮬레이션(${startDate}~${endDate} 기준) 결과입니다. **${sortedCh[0]?.channel ?? "최상위 매체"}**${sortedCh[1] ? ` 및 **${sortedCh[1].channel}**` : ""} 중심으로 우선 배분하는 안을 제안합니다. (※ 과거 데이터 기반 단순 시뮬레이션이며 실제 성과 보장 아님)`;
  }
  // 2) 특정 실존 매체 분석 질의
  else if (mentionedChannel) {
    const chAudit = measureTool(
      "run_campaign_audit",
      { channel: mentionedChannel },
      () => {
        const scopedIds = new Set(scopedRangeRecords.map((r) => r.campaignId));
        const chCampaigns = ctx.campaigns.filter(
          (c) => c.channel === mentionedChannel && (!subChannelQuery || scopedIds.has(c.campaignId))
        );
        const res = auditCampaignSettings(chCampaigns);
        return {
          data: res,
          summary: `${mentionedChannel} 캠페인 ${res.totalCampaigns}개 검수 결과 오류 ${res.errorCount}건`,
          snippet: res.issues.filter((i) => i.severity !== "pass"),
        };
      }
    );
    toolCalls.push(chAudit.log);

    const chCampaignsPerf = [...campaigns].sort(
      (a, b) => (b.cpa ?? 0) - (a.cpa ?? 0)
    );
    const worstCpaCamp = chCampaignsPerf[0];

    const cpaDeltaStr = diff.isComparable
      ? `(전기 대비 ${diff.cpaPct !== null ? `${diff.cpaPct > 0 ? "+" : ""}${diff.cpaPct}%` : "N/A"})`
      : `(이전 비교 기간 데이터 부족으로 변화율 미산출)`;

    const channelDisplayLabel = subChannelQuery
      ? subChannelQuery.label
      : mentionedChannel;

    verifiedFacts.push(
      `${channelDisplayLabel} (${effectiveRangeLabel}) CPA는 ${formatKRW(diff.cur.cpa)}${cpaDeltaStr}, ROAS는 ${diff.cur.roas ?? "—"}%, 광고비는 ${formatKRW(diff.cur.spend)}입니다.`
    );
    if (comparisonLimitNotice) verifiedFacts.push(comparisonLimitNotice);
    if (worstCpaCamp) {
      verifiedFacts.push(
        `해당 매체에서 CPA가 가장 높은 캠페인은 '${worstCpaCamp.campaignName}'(CPA ${formatKRW(worstCpaCamp.cpa)}, ROAS ${worstCpaCamp.roas ?? "—"}%)입니다.`
      );
    }
    verifiedFacts.push(
      `${channelDisplayLabel} 기간 내 이상 탐지 ${anomalies.length}건. ${chAudit.data.totalCampaigns ? `캠페인 세팅 오류 ${chAudit.data.errorCount}건이 확인되었습니다.` : "검수할 캠페인 설정 데이터가 없어 세팅 검수 결과는 미확인입니다."}`
    );

    dataInferences.push(
      anomalies.length > 0
        ? `주요 이상 요인은 '${anomalies[0].campaignName}'의 ${anomalies[0].metricName} 변동(${anomalies[0].evidence})입니다.`
        : `해당 기간 ${channelDisplayLabel}에서 임계치 초과 이상치는 없으나 캠페인별 CPA 편차 관리가 필요합니다.`
    );
    hypothesesToVerify.push(
      "오디언스 빈도 포화, 랜딩페이지 이탈률, 세팅 오류 항목의 영향을 교차 점검해야 합니다."
    );

    if (worstCpaCamp) {
      proposals.push({
        id: `PROP-CH-${Date.now()}`,
        title: `${worstCpaCamp.campaignName} 예산 조정 및 세팅 점검`,
        channel: mentionedChannel,
        campaignName: worstCpaCamp.campaignName,
        proposedChange: "일예산 20~25% 하향 검토 및 발견된 세팅·문구 오류 우선 수정",
        expectedImpact: `${channelDisplayLabel} CPA 안정화 및 비효율 지출 차단 기대`,
        requiresApproval: true,
        approvalStatus: "pending",
      });
    }

    answer = `${channelDisplayLabel}(${effectiveRangeLabel}) 성과 분석 결과, CPA는 **${formatKRW(diff.cur.cpa)}**${cpaDeltaStr}, ROAS는 **${diff.cur.roas ?? "—"}%**이며, 가장 부담이 큰 캠페인은 **${worstCpaCamp?.campaignName ?? channelDisplayLabel}**입니다.${comparisonLimitNotice ? ` ※ ${comparisonLimitNotice}` : ""}`;
  }
  // 3) 보고서 생성 질의
  else if (isReportQuery) {
    const auditRes = measureTool("run_campaign_audit", { scope: "all" }, () => {
      const a = auditCampaignSettings(ctx.campaigns);
      return {
        data: a,
        summary: `총 ${a.totalCampaigns}개 캠페인 검수 · 오류 ${a.errorCount}건`,
        snippet: { errors: a.errorCount, warnings: a.warningCount },
      };
    });
    toolCalls.push(auditRes.log);

    const rptCall = measureTool(
      "generate_ops_report",
      { type: "daily", targetDate: endDate },
      () => {
        const rpt = generateReport({
          type: "daily",
          records: ctx.records,
          anomalies,
          auditSummary: auditRes.data,
          dataSourceMode: ctx.dataSourceMode,
        });
        return {
          data: rpt,
          summary: `일간 보고서('${rpt.title}') 생성 완료`,
          snippet: {
            reportId: rpt.id,
            spend: rpt.kpiSnapshot.spend,
            roas: rpt.kpiSnapshot.roas,
            actionsCount: rpt.prioritizedActions.length,
          },
        };
      }
    );
    toolCalls.push(rptCall.log);

    const rpt = rptCall.data;
    verifiedFacts.push(
      `기준일(${maxDate}) 광고비 ${formatKRW(rpt.kpiSnapshot.spend)}, 매출 ${formatKRW(rpt.kpiSnapshot.revenue)}, ROAS ${rpt.kpiSnapshot.roas ?? "—"}%, CPA ${formatKRW(rpt.kpiSnapshot.cpa)}`
    );
    dataInferences.push(rpt.executiveSummary);
    hypothesesToVerify.push(...rpt.hypotheses.slice(0, 2));

    answer = `기준일(${maxDate}) 광고 운영 일간 브리핑 초안을 생성했습니다. 좌측 **Reports** 메뉴에서 8개 전체 섹션을 열람하고 HTML/PDF로 저장할 수 있습니다.`;
  }
  // 4) 최고 성과 캠페인 질의
  else if (isBestQuery) {
    const creativeCall = measureTool(
      "compare_creatives",
      { range: `${startDate}..${endDate}`, topN: 5 },
      () => {
        const list = aggregateByCreative(scopedRangeRecords);
        return {
          data: list,
          summary: `최고 매출 소재: ${list[0]?.creativeName ?? "없음"} (ROAS ${list[0]?.roas ?? "—"}%)`,
          snippet: list.slice(0, 3),
        };
      }
    );
    toolCalls.push(creativeCall.log);

    const top3 = campaigns.slice(0, 3);
    for (const c of top3) {
      verifiedFacts.push(
        `${c.campaignName} (${c.channel}): ROAS ${c.roas ?? "—"}% · 매출 ${formatKRW(c.revenue)} · CPA ${formatKRW(c.cpa)} · 전환 ${c.conversions}건`
      );
    }
    dataInferences.push(
      `기간(${startDate}~${endDate}) 기준 상위 캠페인(${top3[0]?.campaignName ?? "없음"})이 가장 우수한 수익 효율을 기록했습니다.`
    );
    hypothesesToVerify.push(
      "검색·브랜드 캠페인은 노출 볼륨 한계가 있을 수 있으므로 예산 증액 시 한계 CPA 상승 여부를 추적 검증해야 합니다."
    );

    if (top3[0]) {
      proposals.push({
        id: `PROP-SCALE-${Date.now()}`,
        title: `상위 성과 캠페인(${top3[0].campaignName}) 점진적 예산 증액 검토`,
        channel: top3[0].channel,
        campaignName: top3[0].campaignName,
        proposedChange: "일예산 +15% 단계적 증액 테스트 (CPA 모니터링 병행)",
        expectedImpact: "고효율 구간 매출 확대 기대",
        requiresApproval: true,
        approvalStatus: "pending",
      });
    }

    answer = `기간(${startDate}~${endDate}) 기준 성과가 가장 우수한 캠페인은 **${top3[0]?.campaignName ?? "확인 불가"}** (ROAS **${top3[0]?.roas ?? "—"}%**, CPA **${formatKRW(top3[0]?.cpa)}**)${top3[1] ? `이며, 2위는 **${top3[1].campaignName}**(${top3[1].roas ?? "—"}%)` : ""}입니다.`;
  }
  // 5) 광고비 축소 / 비효율 캠페인 질의
  else if (isReduceQuery) {
    const inefficient = [...campaigns]
      .filter((c) => (c.roas ?? 0) < c.targetRoas * 0.9)
      .sort((a, b) => (a.roas ?? 0) - (b.roas ?? 0));

    const trackingExcluded = inefficient.filter((c) =>
      trackingZeroCampaignIds.has(c.campaignId)
    );
    const trueReduceCandidates = inefficient.filter(
      (c) => !trackingZeroCampaignIds.has(c.campaignId)
    );

    for (const c of inefficient.slice(0, 4)) {
      verifiedFacts.push(
        `${c.campaignName} (${c.channel}): ROAS ${c.roas ?? "—"}% (목표 ${c.targetRoas}%), CPA ${formatKRW(c.cpa)}, 광고비 ${formatKRW(c.spend)}`
      );
    }
    if (trackingExcluded.length > 0) {
      dataInferences.push(
        `단, ${trackingExcluded.map((t) => `'${t.campaignName}'`).join(", ")}은(는) 전환 트래킹 누락 상태이므로 예산 축소 대상에서 제외하고 태그 복구를 우선해야 합니다.`
      );
    } else {
      dataInferences.push(
        "목표 ROAS 90% 미만인 하위 캠페인에 대해 광고비 절감 및 소재/타겟 리셋을 우선 검토할 수 있습니다."
      );
    }
    hypothesesToVerify.push(
      "예산 축소 전 게재 위치별 무효 트래픽 여부와 랜딩페이지 이탈률을 먼저 확인해야 합니다."
    );

    for (const c of trueReduceCandidates.slice(0, 2)) {
      proposals.push({
        id: `PROP-CUT-${c.campaignId}-${Date.now()}`,
        title: `${c.campaignName} 일예산 25% 하향 조정안`,
        channel: c.channel,
        campaignName: c.campaignName,
        proposedChange: "목표 ROAS 미달 구간 일예산 25% 축소 및 저효율 소재 점검",
        expectedImpact: `약 ${formatKRW(Math.round(c.spend * 0.25))} 비효율 광고비 절감 기대`,
        requiresApproval: true,
        approvalStatus: "pending",
      });
    }

    const candidateNames =
      trueReduceCandidates.length > 0
        ? trueReduceCandidates
            .slice(0, 3)
            .map((c) => `**${c.campaignName}**`)
            .join(", ")
        : "즉시 축소 대상 캠페인 없음";

    answer = `기간(${startDate}~${endDate}) 목표 ROAS와 트래킹 정합성을 교차 검증한 결과, 실제 예산 축소 검토 대상은 ${candidateNames}입니다.${trackingExcluded.length > 0 ? ` (트래킹 누락이 감지된 **${trackingExcluded[0].campaignName}**은 태그 복구 우선)` : ""}`;
  }
  // 6) 소재 분석 질의
  else if (isCreativeQuery) {
    const creativeCall = measureTool(
      "compare_creatives",
      { range: `${startDate}..${endDate}` },
      () => {
        const list = aggregateByCreative(scopedRangeRecords);
        return {
          data: list,
          summary: `총 ${list.length}개 소재 분석 완료`,
          snippet: list.slice(0, 5),
        };
      }
    );
    toolCalls.push(creativeCall.log);

    const sortedByRoas = [...creativeCall.data].sort(
      (a, b) => (b.roas ?? 0) - (a.roas ?? 0)
    );
    const best = sortedByRoas[0];
    const worst = sortedByRoas[sortedByRoas.length - 1];

    if (best) {
      verifiedFacts.push(
        `최고 효율 소재: '${best.creativeName}' (${best.channel} · ${best.creativeFormat}) — ROAS ${best.roas ?? "—"}%, CTR ${best.ctr ?? "—"}%`
      );
    }
    if (worst && worst.creativeId !== best?.creativeId) {
      verifiedFacts.push(
        `하위 효율 소재: '${worst.creativeName}' (${worst.channel} · ${worst.creativeFormat}) — ROAS ${worst.roas ?? "—"}%, CTR ${worst.ctr ?? "—"}%`
      );
    }
    dataInferences.push(
      "상위 소재의 핵심 소구점을 벤치마킹해 하위 CTR·ROAS 소재를 교체 테스트하는 것이 우선 과제입니다."
    );
    hypothesesToVerify.push(
      "소재 간 노출 비중이 무작위 A/B 테스트로 통제되지 않았으므로 통제 실험으로 순수 소재 효과를 검증해야 합니다."
    );

    answer = `기간(${startDate}~${endDate}) 광고 소재 분석 결과, **${best?.creativeName ?? "확인 불가"}**(ROAS ${best?.roas ?? "—"}%)가 가장 우수하며, **${worst?.creativeName ?? "하위 소재"}**(ROAS ${worst?.roas ?? "—"}%)는 교체 검토가 필요합니다.`;
  }
  // 7) 기본 종합 진단 (절대/상대 기간 모두 정확 반영 + 비교 기간 누락 시 변화율 차단)
  else {
    const channelBreak = measureTool(
      "calculate_kpi_breakdown",
      { range: `${startDate}..${endDate}` },
      () => {
        const ch = aggregateByChannel(scopedRangeRecords);
        return {
          data: ch,
          summary: `${ch.length}개 매체 KPI 및 GA4 괴리율 계산 완료`,
          snippet: ch.map((c) => ({
            channel: c.channel,
            roas: c.roas,
            cpa: c.cpa,
            ga4Gap: c.ga4DiscrepancyPct,
          })),
        };
      }
    );
    toolCalls.push(channelBreak.log);

    const auditCall = measureTool("run_campaign_audit", { scope: "all" }, () => {
      const a = auditCampaignSettings(ctx.campaigns);
      return {
        data: a,
        summary: `세팅 검수 오류 ${a.errorCount}건, 경고 ${a.warningCount}건`,
        snippet: a.issues.filter((i) => i.severity === "error").slice(0, 4),
      };
    });
    toolCalls.push(auditCall.log);

    const criticals = anomalies.filter((a) => a.severity === "critical");
    const uniqueCriticalCampaigns = Array.from(
      new Map(criticals.map((c) => [c.campaignId, c])).values()
    );

    if (diff.isComparable) {
      verifiedFacts.push(
        `조회 기간(${startDate}~${endDate}) 통합 ROAS는 ${diff.cur.roas ?? "—"}%(전기 대비 ${diff.roasPct ?? "—"}%), CPA는 ${formatKRW(diff.cur.cpa)}(전기 대비 ${diff.cpaPct ?? "—"}%), 총 광고비는 ${formatKRW(diff.cur.spend)}, 총 매출은 ${formatKRW(diff.cur.revenue)}입니다.`
      );
    } else {
      verifiedFacts.push(
        `조회 기간(${startDate}~${endDate}) 통합 ROAS는 ${diff.cur.roas ?? "—"}%, CPA는 ${formatKRW(diff.cur.cpa)}, 총 광고비는 ${formatKRW(diff.cur.spend)}, 총 매출은 ${formatKRW(diff.cur.revenue)}입니다.`
      );
      if (comparisonLimitNotice) verifiedFacts.push(comparisonLimitNotice);
    }

    if (uniqueCriticalCampaigns.length > 0) {
      verifiedFacts.push(
        `해당 기간 Critical 이상 징후 ${criticals.length}건이 ${uniqueCriticalCampaigns.length}개 캠페인에서 탐지되었습니다: ${uniqueCriticalCampaigns
          .slice(0, 3)
          .map((c) => `${c.campaignName}(${c.metricName})`)
          .join(", ")}.`
      );
    } else {
      verifiedFacts.push(
        `해당 기간 Critical 이상 징후는 없으며, 전체 이상 ${anomalies.length}건이 관측되었습니다.`
      );
    }
    verifiedFacts.push(
      `캠페인 세팅 검수에서 오류 ${auditCall.data.errorCount}건, 경고 ${auditCall.data.warningCount}건이 확인되었습니다.`
    );

    if (uniqueCriticalCampaigns.length > 0) {
      dataInferences.push(
        `기간 내 주요 이상 원인은 ${uniqueCriticalCampaigns
          .slice(0, 2)
          .map((c) => `'${c.campaignName}'의 ${c.metricName} 이상`)
          .join(" 및 ")}으로 분석됩니다.`
      );
    } else {
      dataInferences.push(
        "해당 기간에는 심각한 급락 이상치 없이 안정적인 운영 추세를 보이고 있습니다."
      );
    }
    hypothesesToVerify.push(
      "트래킹 스크립트 발화 이력, 랜딩페이지 로딩/결제 오류, 경쟁사 프로모션 여부 등 외부 요인을 교차 확인해야 합니다."
    );

    for (const c of uniqueCriticalCampaigns.slice(0, 2)) {
      proposals.push({
        id: `PROP-URGENT-${c.campaignId}-${Date.now()}`,
        title: `${c.campaignName} 긴급 점검 (${c.metricName})`,
        channel: c.channel,
        campaignName: c.campaignName,
        proposedChange: c.recommendation,
        expectedImpact: `${c.metricName} 정상화 및 광고비 손실 방지 기대`,
        requiresApproval: true,
        approvalStatus: "pending",
      });
    }

    const deltaClause = diff.isComparable
      ? `(전기 대비 ${diff.roasPct ?? "—"}%)`
      : `(전기 비교 데이터 부족으로 변화율 미산출)`;

    answer = `조회 기간(${effectiveRangeLabel}) 데이터를 5개 분석 도구로 종합 진단한 결과, 총 광고비 **${formatKRW(diff.cur.spend)}**, 매출 **${formatKRW(diff.cur.revenue)}**, 통합 ROAS는 **${diff.cur.roas ?? "—"}%**${deltaClause}, Critical 이상 징후는 **${criticals.length}건**입니다.${uniqueCriticalCampaigns.length > 0 ? ` 핵심 점검 대상은 **${uniqueCriticalCampaigns.slice(0, 3).map((c) => c.campaignName).join("**, **")}**입니다.` : ""}${comparisonLimitNotice ? ` ※ ${comparisonLimitNotice}` : ""}`;
  }

  // 기간 불일치·일부 누락 안내, 세부 매체 필터 고지, GA4 대체값 안내를 최종 응답과 근거에 일관 반영
  if (
    diff.cur.ga4ConversionsStatus !== "measured" ||
    diff.cur.ga4RevenueStatus !== "measured"
  ) {
    const convTxt =
      diff.cur.ga4ConversionsStatus === "fallback"
        ? "GA4 전환=대체값(괴리율 N/A)"
        : diff.cur.ga4ConversionsStatus === "mixed"
          ? `GA4 전환=일부 실측(${diff.cur.ga4ConversionsMeasuredRows ?? 0}/${diff.cur.totalRows ?? 0}행)`
          : "GA4 전환=실측";
    const revTxt =
      diff.cur.ga4RevenueStatus === "fallback"
        ? "GA4 매출=대체값"
        : diff.cur.ga4RevenueStatus === "mixed"
          ? `GA4 매출=일부 실측(${diff.cur.ga4RevenueMeasuredRows ?? 0}/${diff.cur.totalRows ?? 0}행)`
          : "GA4 매출=실측";
    verifiedFacts.push(
      `[GA4 출처 안내] ${convTxt} · ${revTxt} — 대체값이 포함된 항목은 실제 GA4 정합성 검증 결과로 해석하지 않습니다.`
    );
  }
  if (coverageNotice) {
    verifiedFacts.unshift(coverageNotice);
    answer += ` [기간 안내] ${coverageNotice}`;
  }
  if (subChannelNotice) {
    verifiedFacts.unshift(subChannelNotice);
    answer += ` [세부 매체 안내] ${subChannelNotice}`;
  }

  return {
    answer,
    toolCalls,
    sections: {
      verifiedFacts,
      dataInferences,
      hypothesesToVerify,
    },
    proposals,
  };
}
