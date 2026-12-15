import { AuditIssue, AuditSummary, CampaignSetting } from "./types";

/**
 * 표시광고법·화장품/커머스 광고 실무 기준 주요 금지·주의 과장 표현 패턴
 */
export const DEFAULT_FORBIDDEN_EXPRESSIONS = [
  "100%",
  "무조건",
  "완치",
  "최저가 보장",
  "절대 효과",
  "부작용 없음",
  "단독 1위",
  "기적의",
  "즉각 치료",
];

function parsePricesFromText(text: string): number[] {
  const prices: number[] = [];
  // 예: 49,000원 / 49000원 / 29,000 원
  const regex = /(\d{1,3}(?:,\d{3})+|\d{4,7})\s*원/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const num = Number(match[1].replace(/,/g, ""));
    if (Number.isFinite(num) && num >= 1000) {
      prices.push(num);
    }
  }
  return prices;
}

function daysBetween(startStr: string, endStr: string): number {
  const s = Date.parse(startStr + "T00:00:00Z");
  const e = Date.parse(endStr + "T00:00:00Z");
  if (Number.isNaN(s) || Number.isNaN(e)) return 0;
  return Math.floor((e - s) / (1000 * 60 * 60 * 24)) + 1;
}

/**
 * 캠페인 세팅 및 광고 문구 자동 검수 엔진 (10개 규칙)
 * 주의: 랜딩 URL은 구문/형식 및 UTM 존재 여부만 검증하며, 실제 HTTP 접속(200 OK) 여부는 확인하지 않습니다.
 */
export function auditCampaignSettings(
  campaigns: CampaignSetting[],
  customForbiddenWords: string[] = []
): AuditSummary {
  const issues: AuditIssue[] = [];
  const nameCounts = new Map<string, number>();

  for (const c of campaigns) {
    const key = c.campaignName.trim().toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }

  const forbiddenList = Array.from(
    new Set([...DEFAULT_FORBIDDEN_EXPRESSIONS, ...customForbiddenWords])
  ).filter(Boolean);

  let passedCampaigns = 0;

  for (const c of campaigns) {
    let hasError = false;
    let hasWarning = false;

    const addIssue = (
      ruleCode: string,
      ruleName: string,
      severity: "pass" | "warning" | "error",
      field: string,
      detail: string,
      fixSuggestion: string,
      note?: string
    ) => {
      if (severity === "error") hasError = true;
      if (severity === "warning") hasWarning = true;
      issues.push({
        id: `${c.campaignId}_${ruleCode}`,
        campaignId: c.campaignId,
        campaignName: c.campaignName,
        channel: c.channel,
        ruleCode,
        ruleName,
        severity,
        field,
        detail,
        fixSuggestion,
        note,
      });
    };

    // 1. 시작일 / 종료일 논리 오류
    if (!c.startDate || !c.endDate || c.startDate > c.endDate) {
      addIssue(
        "DATE_INVALID",
        "캠페인 일정 오류",
        "error",
        "startDate / endDate",
        `시작일(${c.startDate || "누락"})이 종료일(${c.endDate || "누락"})보다 늦거나 누락되었습니다.`,
        "캠페인 시작일이 종료일 이전이 되도록 일정을 수정하세요."
      );
    }

    // 2. 일일 예산 및 전체 예산 유효성 & 정합성
    if (!Number.isFinite(c.dailyBudget) || c.dailyBudget <= 0) {
      addIssue(
        "BUDGET_ZERO",
        "일일 예산 미설정/0원 오류",
        "error",
        "dailyBudget",
        `일일 예산이 ₩${c.dailyBudget || 0}로 설정되어 광고 게재가 불가합니다.`,
        "캠페인 목표에 맞는 최소 일일 예산을 입력해 주세요."
      );
    } else if (c.startDate && c.endDate && c.startDate <= c.endDate) {
      const durationDays = daysBetween(c.startDate, c.endDate);
      const projectedMaxSpend = c.dailyBudget * durationDays;
      if (c.totalBudget > 0 && c.totalBudget < c.dailyBudget) {
        addIssue(
          "BUDGET_CONFLICT",
          "일예산이 전체예산 초과",
          "error",
          "totalBudget",
          `일일 예산(₩${c.dailyBudget.toLocaleString()})이 전체 예산(₩${c.totalBudget.toLocaleString()})보다 큽니다.`,
          "전체 예산을 일일 예산 이상으로 상향하거나 일일 예산을 하향 조정하세요."
        );
      } else if (
        c.totalBudget > 0 &&
        projectedMaxSpend > c.totalBudget * 1.5
      ) {
        addIssue(
          "BUDGET_PACING_MISMATCH",
          "기간 대비 예산 설정 불일치",
          "warning",
          "dailyBudget / totalBudget",
          `집행 기간 ${durationDays}일 × 일예산 ₩${c.dailyBudget.toLocaleString()} = ₩${projectedMaxSpend.toLocaleString()}로 전체 예산(₩${c.totalBudget.toLocaleString()})보다 크게 설정되어 조기 소진 위험이 있습니다.`,
          "전체 집행 기간에 맞춰 일일 예산을 재산정하거나 전체 예산을 증액하세요."
        );
      }
    }

    // 3. 중복 캠페인명
    if ((nameCounts.get(c.campaignName.trim().toLowerCase()) ?? 0) > 1) {
      addIssue(
        "DUPLICATE_NAME",
        "중복 캠페인명 탐지",
        "error",
        "campaignName",
        `동일한 캠페인명('${c.campaignName}')이 2개 이상 존재하여 리포트 집계 및 UTM 매핑 혼선을 유발할 수 있습니다.`,
        "매체_목적_소재군_날짜 규칙에 따라 고유한 캠페인명으로 변경하세요."
      );
    }

    // 4. 랜딩 URL 구문 형식 검증 (실제 접속 확인 아님을 명시)
    let parsedUrl: URL | null = null;
    if (!c.landingUrl || /\s/.test(c.landingUrl)) {
      addIssue(
        "URL_SYNTAX_INVALID",
        "랜딩 URL 형식 오류",
        "error",
        "landingUrl",
        `랜딩 URL('${c.landingUrl}')이 비어 있거나 공백 문자가 포함되어 있습니다.`,
        "공백을 제거하고 https:// 로 시작하는 유효한 URL을 입력하세요.",
        "구문 형식 검수 결과이며 실제 서버 HTTP 접속(200 OK)은 별도 확인이 필요합니다."
      );
    } else {
      try {
        const u = new URL(c.landingUrl);
        if (u.protocol !== "https:" && u.protocol !== "http:") {
          throw new Error("invalid protocol");
        }
        parsedUrl = u;
        if (u.protocol === "http:") {
          addIssue(
            "URL_NOT_HTTPS",
            "HTTPS 미사용 경고",
            "warning",
            "landingUrl",
            `랜딩 URL이 보안 프로토콜(HTTPS)이 아닌 HTTP를 사용합니다.`,
            "브라우저 보안 경고 및 트래킹 손실 방지를 위해 HTTPS URL로 교체하세요.",
            "URL 형식 검수만 수행됨(실제 접속 검증 미수행)."
          );
        }
      } catch {
        addIssue(
          "URL_SYNTAX_INVALID",
          "랜딩 URL 프로토콜/도메인 오류",
          "error",
          "landingUrl",
          `유효하지 않은 URL 형식입니다: '${c.landingUrl}'`,
          "https:// 도메인 형식으로 오타(예: htp://)를 수정하세요.",
          "URL 형식 검수만 수행됨(실제 접속 검증 미수행)."
        );
      }
    }

    // 5. UTM 파라미터 누락 검수
    const urlHasUtmSource = parsedUrl?.searchParams.get("utm_source");
    const urlHasUtmMedium = parsedUrl?.searchParams.get("utm_medium");
    const urlHasUtmCampaign = parsedUrl?.searchParams.get("utm_campaign");
    const missingUtms: string[] = [];
    if (!urlHasUtmSource || !c.utmSource) missingUtms.push("utm_source");
    if (!urlHasUtmMedium || !c.utmMedium) missingUtms.push("utm_medium");
    if (!urlHasUtmCampaign || !c.utmCampaign) missingUtms.push("utm_campaign");

    if (missingUtms.length > 0) {
      addIssue(
        "UTM_MISSING",
        "UTM 파라미터 누락",
        "error",
        "landingUrl / UTM",
        `필수 GA4 유입 추적 파라미터(${missingUtms.join(", ")})가 URL 또는 메타 설정에서 누락되었습니다.`,
        `랜딩 URL 뒤에 ?utm_source=${c.channel.toLowerCase().split(" ")[0]}&utm_medium=cpc&utm_campaign=${c.campaignId.toLowerCase()} 형식을 추가하세요.`
      );
    }

    // 6. 전환 이벤트 누락 검수
    if (!c.conversionEvent || c.conversionEvent.trim() === "") {
      addIssue(
        "CONVERSION_EVENT_MISSING",
        "전환 이벤트 미지정",
        c.objective === "Conversion" || c.objective === "Retargeting"
          ? "error"
          : "warning",
        "conversionEvent",
        "캠페인에 최적화 기준 전환 이벤트(Purchase/Lead 등)가 지정되지 않았습니다.",
        "매체 픽셀 또는 전환 API와 연동된 표준 전환 이벤트(예: Purchase)를 연결하세요."
      );
    }

    // 7. 필수 타겟/문구 데이터 누락
    if (!c.targetAudience.trim() || !c.adHeadline.trim() || !c.adCopy.trim()) {
      addIssue(
        "REQUIRED_FIELD_MISSING",
        "필수 광고 설정 데이터 누락",
        "warning",
        "targetAudience / adCopy",
        "타겟 오디언스 설명 또는 광고 제목/본문 중 일부 필수 항목이 비어 있습니다.",
        "집행 전 타겟 조건과 소재 텍스트를 모두 입력하세요."
      );
    }

    // 8. 상품 가격 vs 광고 문구 가격 불일치 검수
    const combinedCopy = `${c.adHeadline} ${c.adCopy}`;
    const mentionedPrices = parsePricesFromText(combinedCopy);
    if (c.productPrice > 0 && mentionedPrices.length > 0) {
      const mismatched = mentionedPrices.filter((p) => p !== c.productPrice);
      if (mismatched.length > 0) {
        addIssue(
          "PRICE_MISMATCH",
          "상품 가격-광고 문구 불일치",
          "error",
          "adHeadline / adCopy",
          `등록 상품가(₩${c.productPrice.toLocaleString()})와 광고 문구 내 표기 가격(${mismatched.map((p) => `₩${p.toLocaleString()}`).join(", ")})이 일치하지 않습니다.`,
          `실제 랜딩페이지 판매가와 동일하게 광고 문구 가격을 ₩${c.productPrice.toLocaleString()}로 통일하거나 할인가 조건을 명시하세요.`
        );
      }
    }

    // 9. 금칙어 및 표시광고 과장 표현 검수
    const matchedForbidden = forbiddenList.filter((word) =>
      combinedCopy.toLowerCase().includes(word.toLowerCase())
    );
    if (matchedForbidden.length > 0) {
      addIssue(
        "FORBIDDEN_COPY",
        "금칙어·과장 표현 위반",
        "error",
        "adCopy",
        `표시광고 기준 위반 또는 과장 표현 위험 문구(${matchedForbidden.map((w) => `'${w}'`).join(", ")})가 감지되었습니다.`,
        "객관적 근거 없는 단정/최상급 표현을 삭제하고 검증 가능한 혜택·리뷰 기반 문구로 수정하세요."
      );
    }

    // 통과 시 pass 기록 추가
    if (!hasError && !hasWarning) {
      passedCampaigns++;
      addIssue(
        "ALL_PASSED",
        "전체 세팅 검수 통과",
        "pass",
        "all",
        "일정, 예산, UTM, 전환 이벤트, 가격 일치, 금칙어 검수를 모두 통과했습니다.",
        "집행 전 랜딩페이지 실제 HTTP 접속 및 결제 테스트만 최종 확인하세요.",
        "랜딩 URL은 형식 검증만 완료되었으며 실제 접속 테스트는 포함되지 않습니다."
      );
    }
  }

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;
  const passCount = issues.filter((i) => i.severity === "pass").length;

  return {
    totalCampaigns: campaigns.length,
    passedCampaigns,
    warningCount,
    errorCount,
    passCount,
    issues,
    urlLiveCheckPerformed: false,
  };
}
