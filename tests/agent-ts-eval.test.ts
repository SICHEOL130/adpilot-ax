import { describe, expect, it } from "vitest";
import {
  DEMO_DATA_SEED,
  generateDemoAdRecords,
  getDemoCampaignSettings,
} from "@/lib/seed-data";
import {
  parseDateRangeFromQuestion,
  runAgentWithTools,
} from "@/lib/agent-tools";
import {
  aggregateByCampaign,
  calculateMetrics,
  filterRecords,
  formatKRW,
  getDateBounds,
  shiftDate,
} from "@/lib/metrics";
import { MAX_UPLOAD_ROWS, parseAdDataFile } from "@/lib/csv-parser";
import { checkGlobalLlmQuotaShared } from "@/lib/rate-limit";

describe("Production TypeScript AI Agent Contextual Evaluation & Upload Guards", () => {
  const records = generateDemoAdRecords(DEMO_DATA_SEED);
  const campaigns = getDemoCampaignSettings();
  const { maxDate } = getDateBounds(records);

  it("1. 다양한 날짜 범위(7일, 14일, 30일) 질의에서 기간·지표명·단위·수치가 문맥적으로 일치한다", () => {
    for (const days of [7, 14, 30]) {
      const start = shiftDate(maxDate, -(days - 1));
      const expected = calculateMetrics(
        filterRecords(records, { startDate: start, endDate: maxDate })
      );
      const res = runAgentWithTools(`최근 ${days}일 성과가 어때?`, {
        records,
        campaigns,
        dataSourceMode: "demo",
      });

      // 기간 날짜 범위 + 지표명(ROAS) + 정확한 수치 + % 단위 검증
      expect(res.answer).toContain(`${start}~${maxDate}`);
      expect(res.answer).toContain(`ROAS는 **${expected.roas}%**`);
      // 확인된 사실에 광고비 원화(₩) 단위 및 정확한 금액 포함 검증
      const joinedFacts = res.sections.verifiedFacts.join(" ");
      expect(joinedFacts).toContain(formatKRW(expected.spend));
      expect(joinedFacts).toContain(`CPA는 ${formatKRW(expected.cpa)}`);
    }
  });

  it("2. 다양한 추가 예산 금액(50만 원, 250만 원)을 정확히 파싱해 단위·금액 일치 응답을 반환한다", () => {
    for (const man of [50, 250]) {
      const expectedKrw = formatKRW(man * 10000);
      const res = runAgentWithTools(
        `광고비 ${man}만 원을 추가 증액하면 어떻게 배분할까?`,
        { records, campaigns, dataSourceMode: "demo" }
      );
      expect(res.answer).toContain(`추가 예산 ${expectedKrw}`);
      expect(
        res.toolCalls.some(
          (t) =>
            t.toolName === "simulate_extra_budget" &&
            t.arguments.additionalBudgetKRW === man * 10000
        )
      ).toBe(true);
    }
  });

  it("3. 매체별/캠페인별 다양한 질문 표현에서 지표명·캠페인명·단위가 정확히 매칭된다", () => {
    const start14 = shiftDate(maxDate, -13);
    const top14 = aggregateByCampaign(
      filterRecords(records, { startDate: start14, endDate: maxDate })
    )[0];

    const resBest = runAgentWithTools("최근 14일 가장 성과가 좋은 캠페인 1위 알려줘", {
      records,
      campaigns,
      dataSourceMode: "demo",
    });
    expect(resBest.answer).toContain(top14.campaignName);
    expect(resBest.answer).toContain(`${top14.roas}%`);
    expect(resBest.answer).toContain(formatKRW(top14.cpa));

    const meta7 = calculateMetrics(
      filterRecords(records, {
        startDate: shiftDate(maxDate, -6),
        endDate: maxDate,
        channels: ["Meta Ads"],
      })
    );
    const resMeta = runAgentWithTools("메타 광고 최근 7일 CPA 분석해줘", {
      records,
      campaigns,
      dataSourceMode: "demo",
    });
    expect(resMeta.answer).toContain("Meta Ads");
    expect(resMeta.answer).toContain(formatKRW(meta7.cpa));
  });

  it("4. CSV 업로드 보안 검증이 잘못된 확장자·크기 초과·필수 컬럼 누락을 안전하게 차단한다", () => {
    const emptyBuf = new ArrayBuffer(0);
    expect(() => parseAdDataFile(emptyBuf, "bad.exe")).toThrow("지원하지 않는 파일 형식");
    expect(() => parseAdDataFile(emptyBuf, "empty.csv")).toThrow("비어 있습니다");

    const hugeBuf = new ArrayBuffer(6 * 1024 * 1024);
    expect(() => parseAdDataFile(hugeBuf, "huge.csv")).toThrow("5MB");

    const missingColBuf = new TextEncoder().encode("foo,bar\n1,2").buffer;
    expect(() => parseAdDataFile(missingColBuf, "invalid.csv")).toThrow("필수 컬럼");
  });

  it("5. [회귀] 절대 날짜 범위(예: 2026년 11월 1일~10일)를 정확히 파싱하고 해당 기간 지표만 분석한다", () => {
    const parsed = parseDateRangeFromQuestion(
      "2026년 11월 1일~10일 광고 성과 분석해줘",
      "2026-09-16",
      "2026-12-14"
    );
    expect(parsed.startDate).toBe("2026-11-01");
    expect(parsed.endDate).toBe("2026-11-10");
    expect(parsed.windowDays).toBe(10);
    expect(parsed.isExplicitAbsolute).toBe(true);

    const expected = calculateMetrics(
      filterRecords(records, {
        startDate: "2026-11-01",
        endDate: "2026-11-10",
      })
    );
    const res = runAgentWithTools("2026년 11월 1일~10일 성과 알려줘", {
      records,
      campaigns,
      dataSourceMode: "demo",
    });
    expect(res.answer).toContain("2026-11-01~2026-11-10");
    expect(res.answer).toContain(`ROAS는 **${expected.roas}%**`);
    expect(res.answer).toContain(formatKRW(expected.spend));

    // 보유 기간 밖 절대 날짜 요청 시 전체 데이터 대체 없이 미존재 안내
    const outOfRange = runAgentWithTools("2025년 1월 1일~10일 성과 알려줘", {
      records,
      campaigns,
      dataSourceMode: "demo",
    });
    expect(outOfRange.answer).toContain("찾을 수 없습니다");
    expect(outOfRange.answer).toContain("2026-09-16~2026-12-14");
  });

  it("6. [회귀] 존재하지 않는 캠페인이나 매체 질문에는 전체 데이터로 대체하지 않고 미존재를 안내한다", () => {
    const unknownChannel = runAgentWithTools("틱톡 광고 최근 7일 CPA 알려줘", {
      records,
      campaigns,
      dataSourceMode: "demo",
    });
    expect(unknownChannel.answer).toContain("TikTok Ads");
    expect(unknownChannel.answer).toContain("찾을 수 없습니다");

    const unknownCampaign = runAgentWithTools(
      "CMP-UNKNOWN-999 캠페인 성과 분석해줘",
      { records, campaigns, dataSourceMode: "demo" }
    );
    expect(unknownCampaign.answer).toContain("CMP-UNKNOWN-999");
    expect(unknownCampaign.answer).toContain("찾을 수 없습니다");

    const unknownNamedCampaign = runAgentWithTools(
      "블랙프라이데이특가 캠페인 ROAS 알려줘",
      { records, campaigns, dataSourceMode: "demo" }
    );
    expect(unknownNamedCampaign.answer).toContain("블랙프라이데이특가");
    expect(unknownNamedCampaign.answer).toContain("찾을 수 없습니다");
  });

  it("7. [회귀] 이전 비교 기간 데이터가 부족하거나 누락된 경우 부정확한 변화율을 제공하지 않고 한계를 명시한다", () => {
    // 2026-09-16~2026-09-22는 데이터셋 첫 7일이므로 직전 7일 데이터가 0일(누락)
    const firstWeek = runAgentWithTools("2026-09-16 ~ 2026-09-22 성과 어때?", {
      records,
      campaigns,
      dataSourceMode: "demo",
    });
    expect(firstWeek.answer).toContain("2026-09-16~2026-09-22");
    expect(firstWeek.answer).toContain("변화율은 산출하지 않았습니다");
    expect(firstWeek.answer).not.toContain("전기 대비 +");

    // 2026-09-19~2026-09-25(7일)는 직전 기간(09-12~09-18) 중 3일만 존재(부분 누락)
    const partialPrev = runAgentWithTools("2026-09-19 ~ 2026-09-25 성과 어때?", {
      records,
      campaigns,
      dataSourceMode: "demo",
    });
    expect(partialPrev.answer).toContain("일부 누락(3일/7일)");
    expect(partialPrev.answer).toContain("변화율은 산출하지 않았습니다");
  });

  it("8. [회귀] CSV 최대 20,000행 제한 일치 및 프로덕션 다중 인스턴스 공유 저장소 미설정 시 Live LLM 차단 검증", async () => {
    expect(MAX_UPLOAD_ROWS).toBe(20000);

    const prevVercel = process.env.VERCEL;
    const prevRedisUrl = process.env.UPSTASH_REDIS_REST_URL;
    const prevOverride = process.env.ALLOW_INMEMORY_LIVE_LLM;
    try {
      process.env.VERCEL = "1";
      delete process.env.UPSTASH_REDIS_REST_URL;
      process.env.ALLOW_INMEMORY_LIVE_LLM = "false";

      const quota = await checkGlobalLlmQuotaShared();
      expect(quota.allowed).toBe(false);
      expect(quota.scope).toBe("blocked-no-shared-store");
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevRedisUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
      else process.env.UPSTASH_REDIS_REST_URL = prevRedisUrl;
      if (prevOverride === undefined) delete process.env.ALLOW_INMEMORY_LIVE_LLM;
      else process.env.ALLOW_INMEMORY_LIVE_LLM = prevOverride;
    }
  });

  it("9. [정확성] 존재하지 않는 달력 날짜(2월 30일, 4월 31일, 13월 1일 등) 입력 시 오류를 안내하고 분석을 중단한다", () => {
    const invalidCases = [
      "2026년 2월 30일 광고 성과 알려줘",
      "2026-04-31 ~ 2026-05-05 성과 분석해줘",
      "2026-13-01 성과 어때?",
    ];
    for (const q of invalidCases) {
      const parsed = parseDateRangeFromQuestion(q, "2026-09-16", "2026-12-14");
      expect(parsed.error?.kind).toBe("INVALID_DATE");

      const res = runAgentWithTools(q, {
        records,
        campaigns,
        dataSourceMode: "demo",
      });
      expect(res.answer).toContain("존재하지 않는 날짜");
      expect(res.toolCalls[0]?.toolName).toBe("validate_date_range");
    }
  });

  it("10. [정확성] 시작일이 종료일보다 늦은 역전 기간 입력 시 임의로 바꾸지 않고 순서 오류를 안내한다", () => {
    const reversedCases = [
      "2026-11-20 ~ 2026-11-10 광고 성과 알려줘",
      "2026년 11월 20일~10일 성과 분석해줘",
    ];
    for (const q of reversedCases) {
      const parsed = parseDateRangeFromQuestion(q, "2026-09-16", "2026-12-14");
      expect(parsed.error?.kind).toBe("REVERSED_RANGE");

      const res = runAgentWithTools(q, {
        records,
        campaigns,
        dataSourceMode: "demo",
      });
      expect(res.answer).toContain("시작일");
      expect(res.answer).toContain("늦습니다");
      expect(res.toolCalls[0]?.toolName).toBe("validate_date_range");
    }
  });

  it("11. [정확성] 요청 기간이 보유 기간과 부분 불일치하거나 기간 내 일자가 누락된 경우 명확히 안내한다", () => {
    // 2026-09-01~2026-09-20 (20일 요청, 실제 보유는 09-16~09-20 5일)
    const partial = runAgentWithTools("2026-09-01 ~ 2026-09-20 성과 알려줘", {
      records,
      campaigns,
      dataSourceMode: "demo",
    });
    expect(partial.answer).toContain("일부 불일치");
    expect(partial.answer).toContain("2026-09-16~2026-09-20");
    expect(partial.answer).toContain("5/20일");

    // 기간 중 2026-11-03 하루가 누락된 커스텀 데이터셋
    const gapped = records.filter((r) => r.date !== "2026-11-03");
    const gapRes = runAgentWithTools("2026-11-01 ~ 2026-11-05 성과 알려줘", {
      records: gapped,
      campaigns,
      dataSourceMode: "uploaded",
    });
    expect(gapRes.answer).toContain("1일 누락");
    expect(gapRes.answer).toContain("4일");
  });

  it("12. [정확성] 인스타그램/페이스북 세부 매체 데이터가 없을 때는 임의 분석을 차단하고, 명시 데이터가 있을 때만 한정 분석한다", () => {
    // 기본 데모 데이터는 Meta Ads 통합 단위로만 집계되어 세부 매체 데이터 없음
    for (const [q, label] of [
      ["인스타그램 광고 최근 7일 성과 알려줘", "인스타그램 (Instagram)"],
      ["페이스북 CPA 분석해줘", "페이스북 (Facebook)"],
    ]) {
      const res = runAgentWithTools(q, {
        records,
        campaigns,
        dataSourceMode: "demo",
      });
      expect(res.answer).toContain(label);
      expect(res.answer).toContain("분리되어 있지 않습니다");
      expect(res.answer).toContain("임의로 추정·제공하지 않습니다");
      expect(res.toolCalls[0]?.toolName).toBe("validate_entity_scope");
    }

    // 세부 매체(Instagram)가 명시된 업로드 CSV에서는 해당 레코드만 한정 분석
    const csvWithIg = [
      "date,channel,campaign_name,ad_group,spend,impressions,clicks,conversions,revenue",
      "2026-12-13,Instagram,IG_겨울룩북,Instagram_릴스,200000,10000,300,10,800000",
      "2026-12-14,Instagram,IG_겨울룩북,Instagram_릴스,200000,10000,300,10,800000",
      "2026-12-14,Meta Ads,Meta_일반배너,일반_타겟,500000,20000,200,5,500000",
    ].join("\n");
    const parsed = parseAdDataFile(
      new TextEncoder().encode(csvWithIg).buffer,
      "instagram_split.csv"
    );
    const igRes = runAgentWithTools("2026-12-13 ~ 2026-12-14 인스타그램 성과 알려줘", {
      records: parsed.records,
      campaigns: [],
      dataSourceMode: "uploaded",
    });
    expect(igRes.answer).toContain("인스타그램 (Instagram)");
    expect(igRes.answer).toContain("ROAS는 **400%**");
    expect(igRes.answer).toContain("₩20,000");
    expect(igRes.answer).not.toContain("Meta_일반배너");
  });

  it("13. [정확성] CSV 내 존재하지 않는 날짜 행 제외·경고 및 11개 광고 성과 지표 계산 정확성을 검증한다", () => {
    const csvWithBadDate = [
      "date,channel,campaign_name,spend,impressions,clicks,conversions,revenue,ga4_conversions",
      "2026-02-30,Google Ads,잘못된날짜_캠페인,100000,5000,100,5,300000,5",
      "2026-12-14,Google Ads,정상_캠페인,250000,10000,250,10,1000000,8",
    ].join("\n");
    const parsed = parseAdDataFile(
      new TextEncoder().encode(csvWithBadDate).buffer,
      "date_validation.csv"
    );
    expect(parsed.rowCount).toBe(1);
    expect(parsed.skippedRows).toBe(1);
    expect(parsed.warnings.some((w) => w.includes("2026-02-30"))).toBe(true);

    const m = calculateMetrics(parsed.records);
    expect(m.spend).toBe(250000);
    expect(m.revenue).toBe(1000000);
    expect(m.impressions).toBe(10000);
    expect(m.clicks).toBe(250);
    expect(m.conversions).toBe(10);
    expect(m.ctr).toBe(2.5); // 250 / 10000 * 100
    expect(m.cpc).toBe(1000); // 250000 / 250
    expect(m.cpm).toBe(25000); // 250000 / 10000 * 1000
    expect(m.cpa).toBe(25000); // 250000 / 10
    expect(m.cvr).toBe(4); // 10 / 250 * 100
    expect(m.roas).toBe(400); // 1000000 / 250000 * 100
    expect(m.ga4DiscrepancyPct).toBe(25); // (10 - 8) / 8 * 100

    // 0 나누기 안전 처리 검증
    const zeroMetrics = calculateMetrics([
      {
        ...parsed.records[0],
        spend: 0,
        impressions: 0,
        clicks: 0,
        conversions: 0,
        revenue: 0,
        ga4Conversions: 0,
      },
    ]);
    expect(zeroMetrics.ctr).toBeNull();
    expect(zeroMetrics.cpc).toBeNull();
    expect(zeroMetrics.cpm).toBeNull();
    expect(zeroMetrics.cpa).toBeNull();
    expect(zeroMetrics.cvr).toBeNull();
    expect(zeroMetrics.roas).toBeNull();
    expect(zeroMetrics.ga4DiscrepancyPct).toBe(0);
  });
});
