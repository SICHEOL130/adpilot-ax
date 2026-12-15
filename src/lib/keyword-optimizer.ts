import { KeywordRecommendation, SearchTermRecord } from "./types";
import { roundTo, safeDivide } from "./metrics";

/**
 * 검색어 보고서를 분석해 고효율 신규 확장 키워드(Exact)와
 * 광고비 낭비성 제외 키워드(Negative)를 자동 추천합니다.
 */
export function analyzeSearchTerms(
  terms: SearchTermRecord[]
): KeywordRecommendation[] {
  const recommendations: KeywordRecommendation[] = [];

  for (const t of terms) {
    const roas = roundTo(safeDivide(t.revenue * 100, t.spend), 1);
    const cpa = roundTo(safeDivide(t.spend, t.conversions), 0);

    // 신규 확장(정확일치 승격) 조건: 전환 >= 10, ROAS >= 400%, 현재 Exact가 아님
    if (t.conversions >= 10 && (roas ?? 0) >= 400 && t.matchType !== "Exact") {
      recommendations.push({
        searchTerm: t.searchTerm,
        channel: t.channel,
        campaignName: t.campaignName,
        action: "ADD_EXACT",
        spend: t.spend,
        clicks: t.clicks,
        conversions: t.conversions,
        roas,
        cpa,
        reason: `ROAS ${roas}% · 전환 ${t.conversions}건의 고효율 검색어입니다. 정확일치(Exact) 키워드로 분리 등록하여 입찰을 집중 관리하세요.`,
      });
    }
    // 제외 키워드 조건: 광고비 >= 120,000원 & 전환 0건, 또는 광고비 >= 180,000원 & ROAS < 50%
    else if (
      (t.spend >= 120000 && t.conversions === 0) ||
      (t.spend >= 180000 && (roas ?? 0) < 50)
    ) {
      recommendations.push({
        searchTerm: t.searchTerm,
        channel: t.channel,
        campaignName: t.campaignName,
        action: "EXCLUDE_NEGATIVE",
        spend: t.spend,
        clicks: t.clicks,
        conversions: t.conversions,
        roas,
        cpa,
        reason: `광고비 ₩${t.spend.toLocaleString()} 소진 대비 전환 ${t.conversions}건(ROAS ${roas ?? 0}%)으로 구매 의도가 낮은 검색어입니다. 제외 키워드 등록을 권장합니다.`,
      });
    }
  }

  return recommendations.sort((a, b) => {
    if (a.action !== b.action) {
      return a.action === "EXCLUDE_NEGATIVE" ? -1 : 1;
    }
    return b.spend - a.spend;
  });
}
