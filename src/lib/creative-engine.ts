import {
  AdChannel,
  ChannelCreativeCopy,
  CreativeComplianceCheck,
  CreativeGenerationResult,
  CreativeInput,
} from "./types";
import { DEFAULT_FORBIDDEN_EXPRESSIONS } from "./campaign-auditor";

/**
 * 매체별 공개 문서 기준 권장 텍스트 길이 규격
 * - Google Ads RSA: 제목 최대 30바이트/영문 30자(한글 약 15자), 설명 최대 90바이트(한글 약 45자)
 * - Meta Ads: 기본 문구 권장 125자 이내(피드 절단 방지), 제목 권장 40자 이내
 * - Naver 파워링크: 제목 15자 이내, 설명 45자 이내
 * - Kakao 비즈보드/디스플레이: 메인 카피 권장 18자 이내, 서브 카피 권장 30자 이내
 */
export const CHANNEL_CREATIVE_SPECS: Record<
  AdChannel,
  {
    headlineMaxChars: number;
    descriptionMaxChars: number;
    referenceNote: string;
  }
> = {
  "Google Ads": {
    headlineMaxChars: 15,
    descriptionMaxChars: 45,
    referenceNote:
      "Google Ads 반응형 검색광고 기준(한글 2바이트 환산 권장: 제목 15자, 설명 45자 이내)",
  },
  "Meta Ads": {
    headlineMaxChars: 40,
    descriptionMaxChars: 125,
    referenceNote:
      "Meta 피드·릴스 가독성 권장 기준(제목 40자, 기본 텍스트 모바일 접힘 전 125자 이내)",
  },
  "Naver Search": {
    headlineMaxChars: 15,
    descriptionMaxChars: 45,
    referenceNote:
      "네이버 검색광고 파워링크 공식 규격 기준(제목 15자, 설명 45자 이내)",
  },
  "Kakao Moment": {
    headlineMaxChars: 18,
    descriptionMaxChars: 30,
    referenceNote:
      "카카오모먼트 배너/비즈보드 실무 권장 가독성 기준(메인 18자, 서브 30자 이내)",
  },
};

function trimToMax(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  return clean.slice(0, Math.max(1, maxChars - 1)).trim() + "…";
}

function formatPriceTag(price: number, discountPrice?: number): string {
  const effective =
    discountPrice && discountPrice > 0 && discountPrice < price
      ? discountPrice
      : price;
  return `${effective.toLocaleString("ko-KR")}원`;
}

/**
 * 생성된 광고 문구에 대한 자동 컴플라이언스 검수
 */
export function validateCreativeResult(
  input: CreativeInput,
  channelCopies: ChannelCreativeCopy[]
): CreativeComplianceCheck[] {
  const checks: CreativeComplianceCheck[] = [];
  const allForbidden = Array.from(
    new Set([...DEFAULT_FORBIDDEN_EXPRESSIONS, ...input.forbiddenWords])
  ).filter((w) => w.trim().length > 0);

  const allText = channelCopies
    .flatMap((c) => [...c.headlines, ...c.descriptions, c.cta])
    .join(" ");

  // 1. 금칙어 검수
  const hitForbidden = allForbidden.filter((w) =>
    allText.toLowerCase().includes(w.toLowerCase())
  );
  if (hitForbidden.length > 0) {
    checks.push({
      category: "금칙어",
      status: "error",
      detail: `금칙어 또는 표시광고 제한 표현(${hitForbidden.join(", ")})이 생성 문구에 포함되었습니다.`,
      suggestion: "해당 단어를 객관적 수치·혜택 표현으로 대체하세요.",
    });
  } else {
    checks.push({
      category: "금칙어",
      status: "pass",
      detail: `기본 표시광고 금칙어 및 사용자 지정 금칙어(${allForbidden.length}개) 위반 없음.`,
      suggestion: "유지 가능",
    });
  }

  // 2. 과장 표현 패턴 검수
  const hypePatterns = [/완벽한/, /최고의/, /단언컨대/, /무조건/, /기적/];
  const hitHype = hypePatterns
    .filter((rx) => rx.test(allText))
    .map((rx) => rx.source);
  if (hitHype.length > 0) {
    checks.push({
      category: "과장 표현",
      status: "warning",
      detail: `주관적 최상급·과장 표현 패턴(${hitHype.join(", ")})이 감지되었습니다.`,
      suggestion: "매체 심사 반려 예방을 위해 구체적인 사용 경험/스펙 표현으로 순화하세요.",
    });
  } else {
    checks.push({
      category: "과장 표현",
      status: "pass",
      detail: "과도한 최상급·단정형 과장 표현이 감지되지 않았습니다.",
      suggestion: "유지 가능",
    });
  }

  // 3. 가격/혜택 일치 검수
  const expectedPrice =
    input.discountPrice && input.discountPrice > 0
      ? input.discountPrice
      : input.price;
  const priceMatches = Array.from(
    allText.matchAll(/(\d{1,3}(?:,\d{3})+|\d{4,7})\s*원/g)
  ).map((m) => Number(m[1].replace(/,/g, "")));

  const mismatchedPrices = priceMatches.filter(
    (p) => p !== input.price && p !== expectedPrice
  );
  if (mismatchedPrices.length > 0) {
    checks.push({
      category: "가격/혜택 일치",
      status: "error",
      detail: `입력된 판매가(${expectedPrice.toLocaleString()}원)와 다른 금액(${mismatchedPrices.map((p) => `${p.toLocaleString()}원`).join(", ")})이 문구에 표기되었습니다.`,
      suggestion: `모든 문구의 가격을 ${expectedPrice.toLocaleString()}원으로 통일하세요.`,
    });
  } else {
    checks.push({
      category: "가격/혜택 일치",
      status: "pass",
      detail: `문구 내 표기 가격이 입력 상품가(${expectedPrice.toLocaleString()}원)와 일치합니다.`,
      suggestion: "집행 전 자사몰 최종 판매가와 한 번 더 대조하세요.",
    });
  }

  // 4. 브랜드 가이드 키워드 반영 여부
  const guideKeywords = input.brandGuideKeywords.filter((k) => k.trim().length > 0);
  if (guideKeywords.length > 0) {
    const reflected = guideKeywords.filter((k) =>
      allText.toLowerCase().includes(k.toLowerCase())
    );
    if (reflected.length === 0) {
      checks.push({
        category: "브랜드 가이드",
        status: "warning",
        detail: `브랜드 핵심 키워드(${guideKeywords.join(", ")})가 생성된 문구에 직접 포함되지 않았습니다.`,
        suggestion: "최소 1개 이상의 브랜드 핵심 키워드를 제목 또는 본문에 자연스럽게 반영하세요.",
      });
    } else {
      checks.push({
        category: "브랜드 가이드",
        status: "pass",
        detail: `브랜드 키워드 '${reflected.join(", ")}'가 정상 반영되었습니다.`,
        suggestion: "유지 가능",
      });
    }
  } else {
    checks.push({
      category: "브랜드 가이드",
      status: "pass",
      detail: `선택된 톤앤매너('${input.tone}') 기준으로 문구가 생성되었습니다.`,
      suggestion: "브랜드 필수 키워드가 있다면 입력란에 추가해 검수 정확도를 높이세요.",
    });
  }

  // 5. 매체별 글자수 규격 검수
  for (const copy of channelCopies) {
    const spec = CHANNEL_CREATIVE_SPECS[copy.channel];
    const overHeadlines = copy.headlines.filter(
      (h) => h.length > spec.headlineMaxChars
    );
    const overDesc = copy.descriptions.filter(
      (d) => d.length > spec.descriptionMaxChars
    );

    if (overHeadlines.length > 0 || overDesc.length > 0) {
      checks.push({
        category: "매체 길이 규격",
        channel: copy.channel,
        status: "warning",
        detail: `${copy.channel} 권장 글자수(제목 ${spec.headlineMaxChars}자 / 설명 ${spec.descriptionMaxChars}자)를 초과한 문구가 ${overHeadlines.length + overDesc.length}건 있습니다.`,
        suggestion: "초과 문구를 매체 규격에 맞게 축약하세요.",
      });
    } else {
      checks.push({
        category: "매체 길이 규격",
        channel: copy.channel,
        status: "pass",
        detail: `${copy.channel} 제목(≤${spec.headlineMaxChars}자) 및 설명(≤${spec.descriptionMaxChars}자) 규격을 모두 충족합니다.`,
        suggestion: "즉시 세팅 가능",
      });
    }
  }

  return checks;
}

/**
 * 규칙 기반(결정론적) 크리에이티브 패키지 생성기
 * API 키가 없는 환경에서도 즉시 매체 규격 준수 소재 + A/B 테스트안 + 이미지 프롬프트 + 영상 스토리보드를 생성합니다.
 */
export function generateCreativePackageDeterministic(
  input: CreativeInput
): CreativeGenerationResult {
  const priceTag = formatPriceTag(input.price, input.discountPrice);
  const discountRate =
    input.discountPrice && input.discountPrice < input.price
      ? Math.round(((input.price - input.discountPrice) / input.price) * 100)
      : 0;
  const primaryGuide = input.brandGuideKeywords[0] || "";
  const shortProduct =
    input.productName.length > 10
      ? input.productName.slice(0, 10).trim()
      : input.productName;

  const ctaByObjective: Record<CreativeInput["objective"], string> = {
    Conversion: "지금 공식몰에서 구매하기",
    Traffic: "자세히 보러가기",
    Awareness: "브랜드 스토리 확인하기",
    Retargeting: "혜택 적용해 결제하기",
  };

  const tonePrefix: Record<CreativeInput["tone"], string> = {
    "신뢰/전문": "검증된 선택",
    "트렌디/감성": "매일의 루틴을 바꾸는",
    "직관/혜택 강조": discountRate > 0 ? `${discountRate}% 혜택` : "공식몰 특가",
    "미니멀/프리미엄": "본질에 집중한",
  };

  const channelCopies: ChannelCreativeCopy[] = input.channels.map((channel) => {
    const spec = CHANNEL_CREATIVE_SPECS[channel];
    let headlines: string[] = [];
    let descriptions: string[] = [];

    if (channel === "Naver Search" || channel === "Google Ads") {
      headlines = [
        trimToMax(`${shortProduct} ${priceTag}`, spec.headlineMaxChars),
        trimToMax(
          `${primaryGuide ? primaryGuide + " " : ""}${shortProduct}`,
          spec.headlineMaxChars
        ),
        trimToMax(
          discountRate > 0
            ? `${shortProduct} ${discountRate}%할인`
            : `${shortProduct} 공식몰`,
          spec.headlineMaxChars
        ),
      ];
      descriptions = [
        trimToMax(
          `${input.targetAudience}을 위한 ${input.productName}. ${priceTag} 공식몰 혜택을 확인하세요.`,
          spec.descriptionMaxChars
        ),
        trimToMax(
          `${tonePrefix[input.tone]} ${primaryGuide} 케어. ${input.productDescription}`,
          spec.descriptionMaxChars
        ),
      ];
    } else if (channel === "Kakao Moment") {
      headlines = [
        trimToMax(
          `${shortProduct}, ${priceTag}`,
          spec.headlineMaxChars
        ),
        trimToMax(
          `${tonePrefix[input.tone]} ${shortProduct}`,
          spec.headlineMaxChars
        ),
      ];
      descriptions = [
        trimToMax(
          `${primaryGuide ? primaryGuide + " " : ""}${input.targetAudience} 추천 · ${priceTag}`,
          spec.descriptionMaxChars
        ),
      ];
    } else {
      // Meta Ads
      headlines = [
        trimToMax(
          `${tonePrefix[input.tone]} ${input.productName} (${priceTag})`,
          spec.headlineMaxChars
        ),
        trimToMax(
          `${input.targetAudience}이 먼저 찾는 ${primaryGuide || shortProduct}`,
          spec.headlineMaxChars
        ),
      ];
      descriptions = [
        trimToMax(
          `${input.productDescription} 지금 공식몰에서 ${priceTag}${discountRate > 0 ? ` (${discountRate}% 혜택)` : ""}으로 경험해 보세요. ${primaryGuide ? `#${primaryGuide}` : ""}`,
          spec.descriptionMaxChars
        ),
      ];
    }

    return {
      channel,
      headlines,
      descriptions,
      cta: ctaByObjective[input.objective],
      specLimits: spec,
    };
  });

  const abTestVariants: CreativeGenerationResult["abTestVariants"] = [
    {
      variant: "A (혜택 직관형)",
      headline: `${input.productName} ${priceTag}${discountRate > 0 ? ` (${discountRate}% 혜택)` : ""}`,
      body: `${input.targetAudience}을 위한 공식몰 혜택. ${input.productDescription}`,
      cta: "혜택가 바로 확인",
      hypothesis: "가격·할인 수치를 첫 줄에 노출하면 리타겟팅 및 전환 의도 고객의 CTR이 높아질 것",
    },
    {
      variant: "B (문제해결형)",
      headline: `${input.targetAudience}의 고민, ${input.productName}로 가볍게 정리`,
      body: `${primaryGuide ? `${primaryGuide} 기준으로 설계된 ` : ""}${input.productDescription} (${priceTag})`,
      cta: "솔루션 살펴보기",
      hypothesis: "타겟의 페인포인트를 먼저 제시하면 신규 유입(Cold Audience)의 랜딩 체류시간과 CVR이 개선될 것",
    },
    {
      variant: "C (사회적 증거형)",
      headline: `재구매가 증명하는 ${input.productName}, 지금 만나보세요`,
      body: `${tonePrefix[input.tone]} 데일리 선택. 공식몰 정품 ${priceTag} 및 빠른 출고 혜택을 확인하세요.`,
      cta: "후기·상세 보기",
      hypothesis: "신뢰·재구매 시그널을 강조하면 첫 구매 전환 장벽(CPA)이 낮아질 것",
    },
  ];

  const imagePrompts: CreativeGenerationResult["imagePrompts"] = [
    {
      concept: "클린 스튜디오 제품 히어로 컷 (Meta/Google 1:1)",
      aspectRatio: "1:1 (1080×1080)",
      promptEn: `Minimalist commercial product photography of ${input.productName}, soft diffused studio lighting on clean off-white stone podium, subtle natural shadows, modern Korean beauty and lifestyle brand aesthetic, crisp focus, no text, no watermark, 8k editorial quality`,
      promptKo: `${input.productName} 미니멀 상업 제품 사진, 부드러운 자연광과 오프화이트 스톤 오브제 위 배치, 깔끔한 그림자, 모던 브랜드 에디토리얼 톤, 텍스트/워터마크 제외`,
    },
    {
      concept: "타겟 라이프스타일 사용 장면 (Reels/Shorts 9:16)",
      aspectRatio: "9:16 (1080×1920)",
      promptEn: `Authentic lifestyle close-up shot tailored for ${input.targetAudience}, natural morning window light, warm clean interior, showcasing texture and real use of ${input.productName}, high-converting UGC aesthetic, shallow depth of field, no overlay text`,
      promptKo: `${input.targetAudience} 타겟의 자연스러운 일상 사용 장면 클로즈업, 아침 창가 자연광, 깨끗한 인테리어 배경에서 ${input.productName}의 질감과 사용감을 강조한 UGC 스타일`,
    },
  ];

  const videoStoryboard: CreativeGenerationResult["videoStoryboard"] = [
    {
      scene: "Scene 1 · Hook (시선 고정)",
      durationSec: "0–3초",
      visual: `${input.targetAudience}이 일상에서 겪는 불편 상황을 빠른 컷으로 제시 후 제품 클로즈업 전환`,
      caption: `아직도 고민 중이라면? ${shortProduct}로 끝`,
      voiceover: `${input.targetAudience}이라면 한 번쯤 해봤을 고민, 해결 기준은 단순합니다.`,
    },
    {
      scene: "Scene 2 · Product Proof (핵심 특징)",
      durationSec: "3–8초",
      visual: `${input.productName}의 핵심 디테일·질감·사용 전후 대비를 2분할 프레임으로 선명하게 노출`,
      caption: `${primaryGuide || tonePrefix[input.tone]} 핵심 포인트`,
      voiceover: `${input.productDescription}`,
    },
    {
      scene: "Scene 3 · Trust & Routine (사용 맥락)",
      durationSec: "8–12초",
      visual: `실제 데일리 루틴 속 자연스러운 사용 모습 + 깔끔한 패키지 컷`,
      caption: `매일 손이 가는 데일리 솔루션`,
      voiceover: `복잡한 과정 없이 매일 가볍게 유지할 수 있도록 설계했습니다.`,
    },
    {
      scene: "Scene 4 · Offer & CTA (행동 유도)",
      durationSec: "12–15초",
      visual: `화이트 미니멀 엔드카드에 제품 컷과 가격(${priceTag}) 및 공식몰 안내 배지 배치`,
      caption: `${input.productName} ${priceTag} · ${ctaByObjective[input.objective]}`,
      voiceover: `지금 공식몰에서 ${priceTag}에 만나보세요.`,
    },
  ];

  const complianceChecks = validateCreativeResult(input, channelCopies);
  const overallStatus = complianceChecks.some((c) => c.status === "error")
    ? "error"
    : complianceChecks.some((c) => c.status === "warning")
      ? "warning"
      : "pass";

  return {
    id: `CR-GEN-${Date.now()}`,
    createdAt: new Date().toISOString(),
    mode: "rule-based-demo",
    input,
    channelCopies,
    abTestVariants,
    imagePrompts,
    videoStoryboard,
    complianceChecks,
    overallStatus,
  };
}
