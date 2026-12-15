import {
  AdChannel,
  CampaignSetting,
  DailyAdRecord,
  GroundTruthAnomaly,
  SearchTermRecord,
} from "./types";

/**
 * 결정론적 시드 기반 난수 생성기 (Mulberry32)
 * 동일한 시드(20261214)로 실행 시 항상 동일한 90일 광고 데이터를 재현합니다.
 */
export const DEMO_DATA_SEED = 20261214;
export const DEMO_END_DATE = "2026-12-14";
export const DEMO_DAYS = 90;

function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

interface CampaignBlueprint {
  campaignId: string;
  campaignName: string;
  channel: AdChannel;
  adGroup: string;
  creatives: {
    creativeId: string;
    creativeName: string;
    creativeFormat: DailyAdRecord["creativeFormat"];
    weight: number;
  }[];
  dailyBudget: number;
  baseSpendRatio: number;
  baseCpm: number;
  baseCtr: number; // fraction e.g. 0.025
  baseCvr: number; // fraction e.g. 0.042
  avgOrderValue: number;
  targetRoas: number; // %
  targetCpa: number; // KRW
}

const BLUEPRINTS: CampaignBlueprint[] = [
  {
    campaignId: "CMP-GOOGLE-01",
    campaignName: "Google_브랜드검색_핵심키워드",
    channel: "Google Ads",
    adGroup: "브랜드_정확일치",
    creatives: [
      {
        creativeId: "CR-G01-A",
        creativeName: "공식몰 단독 혜택 검색문구 A",
        creativeFormat: "Search Text",
        weight: 0.6,
      },
      {
        creativeId: "CR-G01-B",
        creativeName: "오늘출발 무료배송 검색문구 B",
        creativeFormat: "Search Text",
        weight: 0.4,
      },
    ],
    dailyBudget: 650000,
    baseSpendRatio: 0.94,
    baseCpm: 39000,
    baseCtr: 0.068,
    baseCvr: 0.056,
    avgOrderValue: 82000,
    targetRoas: 450,
    targetCpa: 16000,
  },
  {
    campaignId: "CMP-GOOGLE-02",
    campaignName: "Google_PMax_신규유입_겨울시즌",
    channel: "Google Ads",
    adGroup: "PMax_겨울아우터_에셋그룹",
    creatives: [
      {
        creativeId: "CR-G02-A",
        creativeName: "겨울 신상 룩북 배너 1:1",
        creativeFormat: "Image",
        weight: 0.55,
      },
      {
        creativeId: "CR-G02-B",
        creativeName: "15초 쇼츠 착용컷 영상",
        creativeFormat: "Video",
        weight: 0.45,
      },
    ],
    dailyBudget: 800000,
    baseSpendRatio: 0.96,
    baseCpm: 16800,
    baseCtr: 0.021,
    baseCvr: 0.030,
    avgOrderValue: 94000,
    targetRoas: 340,
    targetCpa: 26000,
  },
  {
    campaignId: "CMP-META-01",
    campaignName: "Meta_ASC_베스트셀러_전환",
    channel: "Meta Ads",
    adGroup: "ASC_전연령_자동타겟",
    creatives: [
      {
        creativeId: "CR-M01-A",
        creativeName: "UGC 후기 릴스 9:16 v3",
        creativeFormat: "Video",
        weight: 0.55,
      },
      {
        creativeId: "CR-M01-B",
        creativeName: "전후비교 카드뉴스 캐러셀",
        creativeFormat: "Carousel",
        weight: 0.45,
      },
    ],
    dailyBudget: 1100000,
    baseSpendRatio: 0.95,
    baseCpm: 19200,
    baseCtr: 0.024,
    baseCvr: 0.041,
    avgOrderValue: 76000,
    targetRoas: 380,
    targetCpa: 21000,
  },
  {
    campaignId: "CMP-META-02",
    campaignName: "Meta_리타겟팅_장바구니이탈",
    channel: "Meta Ads",
    adGroup: "장바구니_14일_미구매",
    creatives: [
      {
        creativeId: "CR-M02-A",
        creativeName: "첫구매 15% 쿠폰 다이나믹 배너",
        creativeFormat: "Carousel",
        weight: 0.65,
      },
      {
        creativeId: "CR-M02-B",
        creativeName: "재입고 알림 리마인드 이미지",
        creativeFormat: "Image",
        weight: 0.35,
      },
    ],
    dailyBudget: 500000,
    baseSpendRatio: 0.92,
    baseCpm: 26500,
    baseCtr: 0.029,
    baseCvr: 0.052,
    avgOrderValue: 78000,
    targetRoas: 420,
    targetCpa: 18500,
  },
  {
    campaignId: "CMP-META-03",
    campaignName: "Meta_신제품런칭_영상트래픽",
    channel: "Meta Ads",
    adGroup: "2534_관심사_뷰티라이프",
    creatives: [
      {
        creativeId: "CR-M03-A",
        creativeName: "신제품 언박싱 숏폼 15s",
        creativeFormat: "Video",
        weight: 1.0,
      },
    ],
    dailyBudget: 450000,
    baseSpendRatio: 0.93,
    baseCpm: 13200,
    baseCtr: 0.022,
    baseCvr: 0.026,
    avgOrderValue: 69000,
    targetRoas: 280,
    targetCpa: 26000,
  },
  {
    campaignId: "CMP-NAVER-01",
    campaignName: "Naver_파워링크_카테고리핵심",
    channel: "Naver Search",
    adGroup: "카테고리_전환고의도",
    creatives: [
      {
        creativeId: "CR-N01-A",
        creativeName: "파워링크 정품보증 텍스트 A",
        creativeFormat: "Search Text",
        weight: 0.5,
      },
      {
        creativeId: "CR-N01-B",
        creativeName: "파워링크 리뷰 4.9 강조 텍스트 B",
        creativeFormat: "Search Text",
        weight: 0.5,
      },
    ],
    dailyBudget: 750000,
    baseSpendRatio: 0.95,
    baseCpm: 54000,
    baseCtr: 0.051,
    baseCvr: 0.054,
    avgOrderValue: 86000,
    targetRoas: 420,
    targetCpa: 19000,
  },
  {
    campaignId: "CMP-NAVER-02",
    campaignName: "Naver_쇼핑검색_주력SKU",
    channel: "Naver Search",
    adGroup: "쇼핑검색_상위노출",
    creatives: [
      {
        creativeId: "CR-N02-A",
        creativeName: "대표 SKU 화이트배경 썸네일",
        creativeFormat: "Image",
        weight: 1.0,
      },
    ],
    dailyBudget: 600000,
    baseSpendRatio: 0.96,
    baseCpm: 31500,
    baseCtr: 0.036,
    baseCvr: 0.048,
    avgOrderValue: 74000,
    targetRoas: 400,
    targetCpa: 18000,
  },
  {
    campaignId: "CMP-KAKAO-01",
    campaignName: "Kakao_비즈보드_리마케팅",
    channel: "Kakao Moment",
    adGroup: "카카오톡_방문자_리타겟",
    creatives: [
      {
        creativeId: "CR-K01-A",
        creativeName: "비즈보드 단독쿠폰 배너",
        creativeFormat: "Image",
        weight: 0.6,
      },
      {
        creativeId: "CR-K01-B",
        creativeName: "비즈보드 마감임박 오브젝트형",
        creativeFormat: "Image",
        weight: 0.4,
      },
    ],
    dailyBudget: 420000,
    baseSpendRatio: 0.91,
    baseCpm: 12800,
    baseCtr: 0.017,
    baseCvr: 0.035,
    avgOrderValue: 72000,
    targetRoas: 320,
    targetCpa: 23000,
  },
  {
    campaignId: "CMP-KAKAO-02",
    campaignName: "Kakao_디스플레이_연말프로모션",
    channel: "Kakao Moment",
    adGroup: "관심사_연말선물_광범위",
    creatives: [
      {
        creativeId: "CR-K02-A",
        creativeName: "연말 기프트세트 메인배너",
        creativeFormat: "Image",
        weight: 1.0,
      },
    ],
    dailyBudget: 380000,
    baseSpendRatio: 0.92,
    baseCpm: 10200,
    baseCtr: 0.015,
    baseCvr: 0.029,
    avgOrderValue: 71000,
    targetRoas: 290,
    targetCpa: 24500,
  },
];

export const GROUND_TRUTH_ANOMALIES: GroundTruthAnomaly[] = [
  {
    campaignId: "CMP-META-02",
    type: "SPEND_SPIKE",
    startDate: "2026-12-10",
    endDate: "2026-12-14",
    description: "Meta 리타겟팅 캠페인 광고비 급증(+85%) 및 일예산 초과 소진",
  },
  {
    campaignId: "CMP-META-02",
    type: "CPA_RISE",
    startDate: "2026-12-10",
    endDate: "2026-12-14",
    description: "Meta 리타겟팅 빈도 포화로 CPA 급상승 및 ROAS 목표 미달",
  },
  {
    campaignId: "CMP-NAVER-01",
    type: "CONVERSION_DROP_ZERO",
    startDate: "2026-12-12",
    endDate: "2026-12-14",
    description:
      "네이버 파워링크 전환 스크립트 누락으로 매체 전환 0건 기록(GA4는 정상 수집)",
  },
  {
    campaignId: "CMP-NAVER-01",
    type: "GA4_DISCREPANCY",
    startDate: "2026-12-12",
    endDate: "2026-12-14",
    description: "네이버 파워링크 매체 전환과 GA4 전환 간 100% 불일치",
  },
  {
    campaignId: "CMP-GOOGLE-02",
    type: "CTR_DROP",
    startDate: "2026-12-11",
    endDate: "2026-12-14",
    description: "Google PMax 소재 피로도로 CTR 급락(-54%) 및 CPC 급등",
  },
  {
    campaignId: "CMP-KAKAO-02",
    type: "ABNORMAL_CLICK_CVR",
    startDate: "2026-12-13",
    endDate: "2026-12-14",
    description: "카카오 연말 프로모션 비정상 클릭 급증(+170%) 대비 CVR 급락(-76%)",
  },
  {
    campaignId: "CMP-META-03",
    type: "GA4_DISCREPANCY",
    startDate: "2026-12-09",
    endDate: "2026-12-14",
    description: "Meta 신제품 캠페인 뷰스루 과다 귀속으로 GA4 대비 42% 괴리",
  },
];

let cachedDemoRecords: DailyAdRecord[] | null = null;

export function generateDemoAdRecords(seed = DEMO_DATA_SEED): DailyAdRecord[] {
  if (seed === DEMO_DATA_SEED && cachedDemoRecords) {
    return cachedDemoRecords;
  }

  const rng = createSeededRng(seed);
  const records: DailyAdRecord[] = [];
  const startDate = addDays(DEMO_END_DATE, -(DEMO_DAYS - 1));

  for (let dayIdx = 0; dayIdx < DEMO_DAYS; dayIdx++) {
    const date = addDays(startDate, dayIdx);
    const dayOfWeek = new Date(date + "T00:00:00Z").getUTCDay();
    // 주말(토/일) 소폭 트래픽 상승 효과
    const weekendFactor = dayOfWeek === 0 || dayOfWeek === 6 ? 1.12 : 1.0;
    // 최근 30일 시즌성 완만한 상승
    const seasonalFactor = dayIdx > 60 ? 1.06 : 1.0;

    for (const bp of BLUEPRINTS) {
      for (const creative of bp.creatives) {
        const noise = (spread: number) => 1 + (rng() - 0.5) * 2 * spread;

        let dailyBudget = Math.round(bp.dailyBudget * creative.weight);
        let spend = Math.round(
          dailyBudget * bp.baseSpendRatio * weekendFactor * noise(0.06)
        );
        let cpm = bp.baseCpm * noise(0.05);
        let ctr = bp.baseCtr * noise(0.06);
        let cvr = bp.baseCvr * seasonalFactor * noise(0.07);
        let aov = bp.avgOrderValue * noise(0.05);

        // --- 의도적 이상 시나리오 주입 (Ground Truth) ---
        // 1. Meta 리타겟팅: 12/10~12/14 광고비 급증(+85%) + 예산 초과 + CPA 상승 + ROAS 급락
        if (
          bp.campaignId === "CMP-META-02" &&
          date >= "2026-12-10" &&
          date <= "2026-12-14"
        ) {
          spend = Math.round(dailyBudget * 1.48 * noise(0.04));
          cpm = bp.baseCpm * 1.38 * noise(0.04);
          cvr = bp.baseCvr * 0.52 * noise(0.05);
        }

        // 2. Google PMax: 12/11~12/14 CTR 급락(-54%) & CPC 급등
        if (
          bp.campaignId === "CMP-GOOGLE-02" &&
          date >= "2026-12-11" &&
          date <= "2026-12-14"
        ) {
          ctr = bp.baseCtr * 0.44 * noise(0.05);
          cpm = bp.baseCpm * 1.08 * noise(0.03);
        }

        // 3. Kakao 프로모션: 12/13~12/14 무효/비정상 클릭 급증 & CVR 급락
        if (
          bp.campaignId === "CMP-KAKAO-02" &&
          date >= "2026-12-13" &&
          date <= "2026-12-14"
        ) {
          ctr = bp.baseCtr * 2.75 * noise(0.04);
          cvr = bp.baseCvr * 0.22 * noise(0.05);
        }

        const impressions = Math.max(100, Math.round((spend / cpm) * 1000));
        const clicks = Math.max(1, Math.round(impressions * ctr));
        let conversions = Math.max(0, Math.round(clicks * cvr));
        let revenue = Math.round(conversions * aov);

        // GA4 기본 차이 (±6% 내 정상 오차)
        let ga4Conversions = Math.max(
          0,
          Math.round(conversions * (0.96 + (rng() - 0.5) * 0.08))
        );
        let ga4Revenue = Math.round(
          revenue * (0.96 + (rng() - 0.5) * 0.08)
        );

        // 4. Naver 파워링크: 12/12~12/14 전환 트래킹 누락 (매체 0, GA4 정상)
        if (
          bp.campaignId === "CMP-NAVER-01" &&
          date >= "2026-12-12" &&
          date <= "2026-12-14"
        ) {
          ga4Conversions = Math.max(4, conversions);
          ga4Revenue = Math.max(300000, revenue);
          conversions = 0;
          revenue = 0;
        }

        // 5. Meta 신제품: 12/09~12/14 GA4 대비 매체 전환 과다 계상(불일치)
        if (
          bp.campaignId === "CMP-META-03" &&
          date >= "2026-12-09" &&
          date <= "2026-12-14"
        ) {
          ga4Conversions = Math.max(1, Math.round(conversions * 0.54));
          ga4Revenue = Math.round(revenue * 0.55);
        }

        records.push({
          id: `${date}_${bp.campaignId}_${creative.creativeId}`,
          date,
          channel: bp.channel,
          campaignId: bp.campaignId,
          campaignName: bp.campaignName,
          adGroup: bp.adGroup,
          creativeId: creative.creativeId,
          creativeName: creative.creativeName,
          creativeFormat: creative.creativeFormat,
          dailyBudget,
          spend,
          impressions,
          clicks,
          conversions,
          revenue,
          ga4Conversions,
          ga4Revenue,
          targetRoas: bp.targetRoas,
          targetCpa: bp.targetCpa,
        });
      }
    }
  }

  if (seed === DEMO_DATA_SEED) {
    cachedDemoRecords = records;
  }
  return records;
}

export function getDemoCampaignSettings(): CampaignSetting[] {
  return [
    {
      campaignId: "CMP-GOOGLE-01",
      campaignName: "Google_브랜드검색_핵심키워드",
      channel: "Google Ads",
      status: "Active",
      objective: "Conversion",
      startDate: "2026-09-16",
      endDate: "2026-12-31",
      dailyBudget: 650000,
      totalBudget: 70000000,
      targetAudience: "브랜드 검색 의도 고객 (전국, 20-54세)",
      conversionEvent: "purchase_complete",
      landingUrl:
        "https://shop.example-brand.kr/collections/best?utm_source=google&utm_medium=cpc&utm_campaign=brand_core",
      utmSource: "google",
      utmMedium: "cpc",
      utmCampaign: "brand_core",
      productName: "루미에르 베리어 크림 50ml",
      productPrice: 49000,
      adHeadline: "루미에르 공식몰 | 베리어 크림 49,000원 오늘출발",
      adCopy: "피부 장벽 케어 베스트셀러. 공식몰 단독 49,000원 및 무료배송 혜택을 확인하세요.",
      targetRoas: 450,
      targetCpa: 16000,
    },
    {
      campaignId: "CMP-GOOGLE-02",
      campaignName: "Google_PMax_신규유입_겨울시즌",
      channel: "Google Ads",
      status: "Active",
      objective: "Conversion",
      startDate: "2026-10-01",
      endDate: "2026-12-31",
      dailyBudget: 800000,
      totalBudget: 25000000, // 오류: 92일 * 80만 = 7360만 > 전체예산 2500만
      targetAudience: "겨울 보습 스킨케어 관심 신규 고객",
      conversionEvent: "purchase_complete",
      landingUrl: "https://shop.example-brand.kr/winter-event", // 오류: UTM 파라미터 누락
      utmSource: "google",
      utmMedium: "",
      utmCampaign: "",
      productName: "겨울 고보습 세럼 세트",
      productPrice: 68000,
      adHeadline: "겨울 고보습 세럼 68,000원 시즌 한정 세트",
      adCopy: "건조한 계절 보습 케어. 지금 공식몰에서 겨울 한정 구성을 만나보세요.",
      targetRoas: 340,
      targetCpa: 26000,
    },
    {
      campaignId: "CMP-META-01",
      campaignName: "Meta_ASC_베스트셀러_전환",
      channel: "Meta Ads",
      status: "Active",
      objective: "Conversion",
      startDate: "2026-09-16",
      endDate: "2026-12-31",
      dailyBudget: 1100000,
      totalBudget: 120000000,
      targetAudience: "Advantage+ 자동 타겟 (대한민국 20-49세)",
      conversionEvent: "Purchase",
      landingUrl:
        "https://shop.example-brand.kr/products/barrier-cream?utm_source=meta&utm_medium=paid_social&utm_campaign=asc_best",
      utmSource: "meta",
      utmMedium: "paid_social",
      utmCampaign: "asc_best",
      productName: "루미에르 베리어 크림 50ml",
      productPrice: 49000,
      adHeadline: "4.9점 후기 베리어 크림 49,000원",
      adCopy: "재구매로 검증된 보습 장벽 케어. 공식몰에서 49,000원에 만나보세요.",
      targetRoas: 380,
      targetCpa: 21000,
    },
    {
      campaignId: "CMP-META-02",
      campaignName: "Meta_리타겟팅_장바구니이탈",
      channel: "Meta Ads",
      status: "Active",
      objective: "Retargeting",
      startDate: "2026-12-20", // 오류: 시작일이 종료일보다 늦음
      endDate: "2026-12-10",
      dailyBudget: 500000,
      totalBudget: 15000000,
      targetAudience: "최근 14일 장바구니 담기 미구매 고객",
      conversionEvent: "Purchase",
      landingUrl:
        "https://shop.example-brand.kr/cart?utm_source=meta&utm_medium=retargeting&utm_campaign=cart_recovery",
      utmSource: "meta",
      utmMedium: "retargeting",
      utmCampaign: "cart_recovery",
      productName: "루미에르 베리어 크림 50ml",
      productPrice: 49000,
      adHeadline: "장바구니 상품 29,000원 초특가 놓치지 마세요", // 오류: 상품가 49,000원 vs 문구 29,000원 불일치
      adCopy: "지금 결제하면 무조건 최저가 보장! 100% 피부 개선 효과를 경험하세요.", // 오류: 금칙어/과장표현
      targetRoas: 420,
      targetCpa: 18500,
    },
    {
      campaignId: "CMP-META-03",
      campaignName: "Meta_신제품런칭_영상트래픽",
      channel: "Meta Ads",
      status: "Active",
      objective: "Traffic",
      startDate: "2026-11-01",
      endDate: "2026-12-31",
      dailyBudget: 450000,
      totalBudget: 30000000,
      targetAudience: "25-34세 뷰티·라이프스타일 관심사",
      conversionEvent: "", // 오류: 전환 이벤트 누락
      landingUrl:
        "https://shop.example-brand.kr/new-launch?utm_source=meta&utm_medium=video&utm_campaign=new_launch",
      utmSource: "meta",
      utmMedium: "video",
      utmCampaign: "new_launch",
      productName: "글로우 앰플 미스트",
      productPrice: 36000,
      adHeadline: "신제품 글로우 앰플 미스트 36,000원 런칭",
      adCopy: "가볍게 밀착되는 수분 광채 미스트. 공식몰에서 36,000원으로 만나보세요.",
      targetRoas: 280,
      targetCpa: 26000,
    },
    {
      campaignId: "CMP-NAVER-01",
      campaignName: "Naver_파워링크_카테고리핵심",
      channel: "Naver Search",
      status: "Active",
      objective: "Conversion",
      startDate: "2026-09-16",
      endDate: "2026-12-31",
      dailyBudget: 750000,
      totalBudget: 85000000,
      targetAudience: "네이버 보습크림/장벽크림 검색 유저",
      conversionEvent: "naver_purchase",
      landingUrl:
        "https://shop.example-brand.kr/naver-core?utm_source=naver&utm_medium=cpc&utm_campaign=powerlink_core",
      utmSource: "naver",
      utmMedium: "cpc",
      utmCampaign: "powerlink_core",
      productName: "루미에르 베리어 크림 50ml",
      productPrice: 49000,
      adHeadline: "민감피부 보습크림 49,000원 | 루미에르 공식",
      adCopy: "네이버 리뷰 4.9점 장벽 케어 크림. 당일 발송 및 공식몰 적립 혜택 제공.",
      targetRoas: 420,
      targetCpa: 19000,
    },
    {
      campaignId: "CMP-NAVER-02",
      campaignName: "Naver_쇼핑검색_주력SKU",
      channel: "Naver Search",
      status: "Active",
      objective: "Conversion",
      startDate: "2026-09-16",
      endDate: "2026-12-31",
      dailyBudget: 600000,
      totalBudget: 70000000,
      targetAudience: "네이버 쇼핑 카테고리 탐색 고객",
      conversionEvent: "naver_purchase",
      landingUrl:
        "https://shop.example-brand.kr/sku/01?utm_source=naver&utm_medium=shopping&utm_campaign=sku_main",
      utmSource: "naver",
      utmMedium: "shopping",
      utmCampaign: "sku_main",
      productName: "루미에르 클렌징 밤",
      productPrice: 32000,
      adHeadline: "루미에르 클렌징 밤 32,000원 공식스토어",
      adCopy: "저자극 딥클렌징 밤 32,000원. 첫 구매 고객 샘플 키트 증정.",
      targetRoas: 400,
      targetCpa: 18000,
    },
    {
      campaignId: "CMP-KAKAO-01",
      campaignName: "Kakao_비즈보드_리마케팅",
      channel: "Kakao Moment",
      status: "Active",
      objective: "Retargeting",
      startDate: "2026-09-20",
      endDate: "2026-12-31",
      dailyBudget: 420000,
      totalBudget: 48000000,
      targetAudience: "자사몰 방문자 + 카카오톡 채널 친구",
      conversionEvent: "kakao_purchase",
      landingUrl:
        "https://shop.example-brand.kr/kakao-vip?utm_source=kakao&utm_medium=display&utm_campaign=bizboard_rm",
      utmSource: "kakao",
      utmMedium: "display",
      utmCampaign: "bizboard_rm",
      productName: "루미에르 베리어 크림 50ml",
      productPrice: 49000,
      adHeadline: "카톡 친구 전용 베리어 크림 49,000원",
      adCopy: "카카오톡 채널 추가 시 즉시 사용 가능한 배송비 쿠폰을 드립니다.",
      targetRoas: 320,
      targetCpa: 23000,
    },
    {
      campaignId: "CMP-KAKAO-02",
      campaignName: "Kakao_디스플레이_연말프로모션",
      channel: "Kakao Moment",
      status: "Active",
      objective: "Conversion",
      startDate: "2026-11-15",
      endDate: "2026-12-31",
      dailyBudget: 380000,
      totalBudget: 20000000,
      targetAudience: "연말 선물 관심 25-44세 여성",
      conversionEvent: "kakao_purchase",
      landingUrl: "htp://shop.example-brand.kr/gift set", // 오류: 잘못된 URL 프로토콜 및 공백
      utmSource: "kakao",
      utmMedium: "display",
      utmCampaign: "year_end_gift",
      productName: "연말 기프트 에디션",
      productPrice: 79000,
      adHeadline: "연말 선물 베스트 에디션 79,000원",
      adCopy: "프리미엄 기프트 패키지 무료 포장. 한정 수량 연말 에디션을 확인하세요.",
      targetRoas: 290,
      targetCpa: 24500,
    },
    {
      campaignId: "CMP-KAKAO-02-DUP",
      campaignName: "Kakao_디스플레이_연말프로모션", // 오류: 중복 캠페인명
      channel: "Kakao Moment",
      status: "Draft",
      objective: "Conversion",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      dailyBudget: 0, // 오류: 일일 예산 0원 이하
      totalBudget: 5000000,
      targetAudience: "",
      conversionEvent: "kakao_purchase",
      landingUrl:
        "https://shop.example-brand.kr/gift?utm_source=kakao&utm_medium=display&utm_campaign=year_end_dup",
      utmSource: "kakao",
      utmMedium: "display",
      utmCampaign: "year_end_dup",
      productName: "연말 기프트 에디션",
      productPrice: 79000,
      adHeadline: "연말 기프트 에디션 79,000원",
      adCopy: "소중한 분을 위한 스킨케어 선물 세트.",
      targetRoas: 290,
      targetCpa: 24500,
    },
  ];
}

export function getDemoSearchTerms(): SearchTermRecord[] {
  return [
    {
      id: "ST-01",
      channel: "Naver Search",
      campaignName: "Naver_파워링크_카테고리핵심",
      adGroup: "카테고리_전환고의도",
      searchTerm: "민감성 피부 장벽 크림 추천",
      matchType: "Broad",
      impressions: 8420,
      clicks: 492,
      spend: 312000,
      conversions: 26,
      revenue: 2210000,
    },
    {
      id: "ST-02",
      channel: "Google Ads",
      campaignName: "Google_브랜드검색_핵심키워드",
      adGroup: "브랜드_정확일치",
      searchTerm: "루미에르 크림 공식몰 쿠폰",
      matchType: "Phrase",
      impressions: 4210,
      clicks: 388,
      spend: 215000,
      conversions: 24,
      revenue: 1968000,
    },
    {
      id: "ST-03",
      channel: "Naver Search",
      campaignName: "Naver_파워링크_카테고리핵심",
      adGroup: "카테고리_전환고의도",
      searchTerm: "무료 화장품 샘플 신청 방법",
      matchType: "Broad",
      impressions: 12600,
      clicks: 342,
      spend: 268000,
      conversions: 0,
      revenue: 0,
    },
    {
      id: "ST-04",
      channel: "Google Ads",
      campaignName: "Google_PMax_신규유입_겨울시즌",
      adGroup: "PMax_겨울아우터_에셋그룹",
      searchTerm: "화장품 제조사 채용 공고",
      matchType: "Broad",
      impressions: 9800,
      clicks: 215,
      spend: 194000,
      conversions: 0,
      revenue: 0,
    },
    {
      id: "ST-05",
      channel: "Naver Search",
      campaignName: "Naver_쇼핑검색_주력SKU",
      adGroup: "쇼핑검색_상위노출",
      searchTerm: "겨울 속건조 수분크림 순위",
      matchType: "Phrase",
      impressions: 7150,
      clicks: 360,
      spend: 228000,
      conversions: 19,
      revenue: 1482000,
    },
    {
      id: "ST-06",
      channel: "Naver Search",
      campaignName: "Naver_파워링크_카테고리핵심",
      adGroup: "카테고리_전환고의도",
      searchTerm: "베리어 크림 당근 중고",
      matchType: "Broad",
      impressions: 6430,
      clicks: 184,
      spend: 149000,
      conversions: 0,
      revenue: 0,
    },
    {
      id: "ST-07",
      channel: "Google Ads",
      campaignName: "Google_브랜드검색_핵심키워드",
      adGroup: "브랜드_정확일치",
      searchTerm: "피부과 저자극 보습크림 선물",
      matchType: "Phrase",
      impressions: 5120,
      clicks: 271,
      spend: 174000,
      conversions: 14,
      revenue: 1176000,
    },
    {
      id: "ST-08",
      channel: "Google Ads",
      campaignName: "Google_PMax_신규유입_겨울시즌",
      adGroup: "PMax_겨울아우터_에셋그룹",
      searchTerm: "화장품 유통기한 확인 사이트",
      matchType: "Broad",
      impressions: 11400,
      clicks: 268,
      spend: 218000,
      conversions: 1,
      revenue: 49000,
    },
  ];
}
