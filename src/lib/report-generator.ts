import {
  AnomalyItem,
  AuditSummary,
  CampaignSetting,
  DailyAdRecord,
  DataSourceMode,
  GeneratedReport,
  ReportType,
} from "./types";
import {
  aggregateByCampaign,
  aggregateByChannel,
  calculateMetrics,
  computePercentChange,
  evaluatePeriodComparisonCoverage,
  filterRecords,
  formatKRW,
  formatNumber,
  getDateBounds,
  shiftDate,
} from "./metrics";

export function generateReport(params: {
  type: ReportType;
  records: DailyAdRecord[];
  anomalies: AnomalyItem[];
  auditSummary: AuditSummary;
  dataSourceMode: DataSourceMode;
  targetCampaignId?: string;
}): GeneratedReport {
  const {
    type,
    records,
    anomalies,
    auditSummary,
    dataSourceMode,
    targetCampaignId,
  } = params;

  const { maxDate } = getDateBounds(records);
  const windowDays =
    type === "daily" ? 1 : type === "weekly" ? 7 : type === "monthly" ? 30 : 14;

  const currentStart = shiftDate(maxDate, -(windowDays - 1));
  const prevEnd = shiftDate(currentStart, -1);
  const prevStart = shiftDate(prevEnd, -(windowDays - 1));

  const scopedRecords =
    type === "campaign" && targetCampaignId
      ? records.filter((r) => r.campaignId === targetCampaignId)
      : records;

  const currentRecords = filterRecords(scopedRecords, {
    startDate: currentStart,
    endDate: maxDate,
  });
  const previousRecords = filterRecords(scopedRecords, {
    startDate: prevStart,
    endDate: prevEnd,
  });

  const curMetrics = calculateMetrics(currentRecords);
  const prevMetrics = calculateMetrics(previousRecords);

  const channelBreakdown = aggregateByChannel(currentRecords);
  const campaigns = aggregateByCampaign(currentRecords);
  const topCampaigns = campaigns.slice(0, 4);
  const bottomCampaigns = [...campaigns]
    .sort((a, b) => (a.roas ?? 9999) - (b.roas ?? 9999))
    .slice(0, 4);

  const relevantAnomalies = anomalies.filter((a) =>
    a.detectedAt >= currentStart && a.detectedAt <= maxDate &&
    (type !== "campaign" || !targetCampaignId || a.campaignId === targetCampaignId)
  ).slice(0, 12);

  const coverage = evaluatePeriodComparisonCoverage({
    currentRecords,
    previousRecords,
    currentStart,
    currentEnd: maxDate,
    previousStart: prevStart,
    previousEnd: prevEnd,
  });
  const comparable = coverage.comparable;
  const compare = (current: number | null, previous: number | null) =>
    comparable ? computePercentChange(current, previous) : null;
  const spendChangePct = compare(curMetrics.spend, prevMetrics.spend);
  const revenueChangePct = compare(curMetrics.revenue, prevMetrics.revenue);
  const roasChangePct = compare(curMetrics.roas, prevMetrics.roas);
  const cpaChangePct = compare(curMetrics.cpa, prevMetrics.cpa);
  const conversionsChangePct = compare(curMetrics.conversions, prevMetrics.conversions);
  const coverageNotice = coverage.reason ? ` (${coverage.reason})` : "";

  const typeTitles: Record<ReportType, string> = {
    daily: `일간 광고 운영 브리핑 (${maxDate})`,
    weekly: `주간 통합 퍼포먼스 리포트 (${currentStart} ~ ${maxDate})`,
    monthly: `월간 광고 성과 및 AX 분석 리포트 (${currentStart} ~ ${maxDate})`,
    campaign: `캠페인 상세 분석 리포트 — ${campaigns[0]?.campaignName ?? "선택 캠페인"}`,
    audit: `광고 세팅·트래킹 오류 자동 검수 보고서 (${maxDate})`,
  };

  const criticalCount = relevantAnomalies.filter(
    (a) => a.severity === "critical"
  ).length;

  const auditNotice = auditSummary.totalCampaigns === 0 ? "캠페인 설정 데이터가 없어 세팅 검수는 수행하지 않았습니다." : `캠페인 세팅 오류 ${auditSummary.errorCount}건이 확인되었습니다.`;
  const executiveSummary =
    type === "audit"
      ? (auditSummary.totalCampaigns === 0 ? auditNotice : `총 ${auditSummary.totalCampaigns}개 캠페인 세팅 검수 결과, 통과 ${auditSummary.passedCampaigns}건, 오류 ${auditSummary.errorCount}건, 경고 ${auditSummary.warningCount}건입니다.${auditSummary.errorCount > 0 ? " 발견된 오류는 집행 전 확인이 필요합니다." : ""}`)
      : `${currentStart}~${maxDate} 기간 관측 데이터의 총 광고비는 ${formatKRW(curMetrics.spend)}(전기 대비 ${spendChangePct !== null ? `${spendChangePct > 0 ? "+" : ""}${spendChangePct}%` : "N/A"}), 매출은 ${formatKRW(curMetrics.revenue)}, 통합 ROAS는 ${curMetrics.roas ?? "—"}%, CPA는 ${formatKRW(curMetrics.cpa)}입니다. 동일 기간 Critical 이상 징후 ${criticalCount}건. ${auditNotice}${coverageNotice}`;

  const hypotheses: string[] = [];
  if (relevantAnomalies.some((a) => a.type === "CONVERSION_DROP_ZERO")) {
    hypotheses.push(
      "[트래킹 누락 가설] 매체 전환이 0건으로 급락했으나 GA4 전환은 정상 수집되고 있어, 매체 전환 스크립트/API 발화 중단으로 인해 보고 ROAS가 실제보다 과소 집계되었을 가능성이 높습니다."
    );
  }
  if (relevantAnomalies.some((a) => a.type === "SPEND_SPIKE" || a.type === "CPA_RISE")) {
    hypotheses.push(
      "[오디언스 포화 및 입찰 급등 가설] 리타겟팅 모수 대비 일예산 초과 소진과 CPM 상승이 동시에 관측되어 빈도(Frequency) 포화로 인한 전환 효율 저하가 발생했을 가능성이 있습니다."
    );
  }
  if (relevantAnomalies.some((a) => a.type === "CTR_DROP")) {
    hypotheses.push(
      "[소재 피로도 가설] 노출 대비 클릭률(CTR)이 이동평균 대비 급락하고 CPC가 동반 상승하여, 주력 소재의 피로도 누적 또는 경쟁사 프로모션 영향이 의심됩니다."
    );
  }
  if (relevantAnomalies.some((a) => a.type === "ABNORMAL_CLICK_CVR")) {
    hypotheses.push(
      "[무효 트래픽/랜딩 이탈 가설] 단기간 클릭 폭증과 CVR 급락이 동시에 발생하여 저품질 지면 유입 또는 모바일 랜딩 로딩 지연 여부를 확인해야 합니다."
    );
  }
  if (hypotheses.length === 0) {
    hypotheses.push(
      "[추가 확인] 현재 설정된 탐지 기준에서 보고할 이상 유형이 확인되지 않았습니다. 데이터 범위와 기준선을 확인한 뒤 판단하세요."
    );
  }

  const prioritizedActions: GeneratedReport["prioritizedActions"] = [];
  if (relevantAnomalies.some((a) => a.type === "CONVERSION_DROP_ZERO")) {
    prioritizedActions.push({
      priority: "P0 (즉시)",
      area: "트래킹/측정",
      action: "전환 0건 발생 캠페인의 매체 전환 스크립트·CAPI 및 GTM 트리거 즉시 복구",
      rationale: "GA4에서 정상 전환이 확인되나 매체 학습 알고리즘에 전환 신호가 끊겨 입찰 최적화가 훼손 중",
    });
  }
  if (auditSummary.errorCount > 0) {
    prioritizedActions.push({
      priority: "P0 (즉시)",
      area: "세팅/컴플라이언스",
      action: `세팅 오류 ${auditSummary.errorCount}건(일정 역전·가격 불일치·금칙어·UTM 누락) 즉시 수정`,
      rationale: "잘못된 가격 표기 및 금칙어는 매체 심사 반려와 표시광고법 리스크를 직접 유발",
    });
  }
  if (relevantAnomalies.some((a) => a.type === "SPEND_SPIKE" || a.type === "BUDGET_OVERRUN")) {
    prioritizedActions.push({
      priority: "P1 (이번 주)",
      area: "예산/입찰 최적화",
      action: "일예산 초과 소진 및 CPA 상승 캠페인 일예산 20~30% 하향 검토(담당자 승인 후 적용)",
      rationale: "효율 저하 구간에서의 초과 소진을 차단하고 고ROAS 검색/ASC 캠페인으로 재배분 필요",
    });
  }
  if (relevantAnomalies.some((a) => a.type === "CTR_DROP")) {
    prioritizedActions.push({
      priority: "P1 (이번 주)",
      area: "크리에이티브",
      action: "CTR 하락 캠페인 대상 신규 변형 소재 3종(A/B 테스트 세트) 투입",
      rationale: "Creative Studio로 브랜드 가이드 준수 신규 훅(Hook) 문구와 비주얼을 빠르게 교체",
    });
  }
  prioritizedActions.push({
    priority: "P2 (검토)",
    area: "GA4 정합성",
    action:
      curMetrics.ga4ConversionsStatus === "fallback"
        ? "GA4 실측 전환·매출 컬럼을 연동하여 매체 전환과의 실제 정합성 검증 체계 구축"
        : "매체별 기여 기간(Click/View-through) 기준 통일 및 주간 GA4 대조 모니터링 자동화 유지",
    rationale:
      curMetrics.ga4ConversionsStatus === "fallback"
        ? "현재 기간 데이터에 GA4 전환 실측값이 없어 매체 전환 대체값이 표시 중이며, 실제 GA4 괴리율 검증은 미수행 상태임"
        : curMetrics.ga4ConversionsStatus === "mixed"
          ? `일부 행(${curMetrics.ga4ConversionsMeasuredRows ?? 0}/${curMetrics.totalRows ?? 0}행)만 GA4 실측 전환을 포함하며, 실측 행 기준 괴리율은 ${curMetrics.ga4DiscrepancyPct ?? "N/A"}%임`
          : `현재 기간 실측 GA4 기준 매체-GA4 전환 괴리율 ${curMetrics.ga4DiscrepancyPct ?? 0}% 수준의 지속적 관리 필요`,
  });

  return {
    id: `RPT-${type.toUpperCase()}-${Date.now()}`,
    type,
    title: typeTitles[type],
    periodLabel: `${currentStart} ~ ${maxDate}`,
    generatedAt: new Date().toISOString(),
    dataSourceMode,
    executiveSummary,
    kpiSnapshot: curMetrics,
    periodComparison: {
      currentPeriodLabel: `${currentStart} ~ ${maxDate}`,
      previousPeriodLabel: `${prevStart} ~ ${prevEnd}`,
      comparable,
      incomparableReason: coverage.reason,
      expectedDays: coverage.expectedDays,
      currentObservedDays: coverage.currentObservedDays,
      previousObservedDays: coverage.previousObservedDays,
      spendChangePct,
      revenueChangePct,
      roasChangePct,
      cpaChangePct,
      conversionsChangePct,
    },
    channelBreakdown,
    topCampaigns,
    bottomCampaigns,
    anomalies: relevantAnomalies,
    auditSummary,
    hypotheses,
    prioritizedActions,
    followUpChecks: [
      "트래킹 수정 완료 후 24시간 내 매체 전환수와 GA4 전환수 재대조 확인",
      "예산 조정안 승인 시 3영업일 후 CPA/ROAS 회복 여부 추적",
      "랜딩 URL은 형식 검수만 수행되었으므로 실제 모바일/PC 접속 및 결제 프로세스 수동 확인 필요",
    ],
  };
}

/**
 * 웹 열람 및 PDF 인쇄/HTML 파일 저장용 독립형 보고서 HTML 렌더링
 */
export function renderReportToHtml(report: GeneratedReport): string {
  const kpi = report.kpiSnapshot;
  const esc = (s: string) =>
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const channelRows = report.channelBreakdown
    .map(
      (c) => `
      <tr>
        <td><strong>${esc(c.channel)}</strong></td>
        <td style="text-align:right">${formatKRW(c.spend)}</td>
        <td style="text-align:right">${formatKRW(c.revenue)}</td>
        <td style="text-align:right">${c.roas ?? "—"}%</td>
        <td style="text-align:right">${formatKRW(c.cpa)}</td>
        <td style="text-align:right">${c.ctr ?? "—"}%</td>
        <td style="text-align:right">${formatNumber(c.conversions)}건</td>
      </tr>`
    )
    .join("");

  const anomalyRows =
    report.anomalies.length > 0
      ? report.anomalies
          .slice(0, 8)
          .map(
            (a) => `
      <tr>
        <td>${esc(a.detectedAt)}</td>
        <td><span class="badge ${a.severity}">${a.severity.toUpperCase()}</span></td>
        <td>${esc(a.campaignName)}</td>
        <td>${esc(a.metricName)}</td>
        <td>${esc(a.evidence)}</td>
      </tr>`
          )
          .join("")
      : `<tr><td colspan="5" style="text-align:center;color:#64748b">탐지된 이상 징후가 없습니다.</td></tr>`;

  const actionRows = report.prioritizedActions
    .map(
      (act) => `
      <tr>
        <td><strong>${esc(act.priority)}</strong></td>
        <td>${esc(act.area)}</td>
        <td>${esc(act.action)}</td>
        <td>${esc(act.rationale)}</td>
      </tr>`
    )
    .join("");

  const ga4ConvTag =
    kpi.ga4ConversionsStatus === "fallback"
      ? "매체 대체값 · 괴리 N/A"
      : kpi.ga4ConversionsStatus === "mixed"
        ? `일부 대체 · 실측 괴리 ${kpi.ga4DiscrepancyPct ?? "N/A"}%`
        : `괴리 ${kpi.ga4DiscrepancyPct ?? 0}%`;
  const ga4RevTag =
    kpi.ga4RevenueStatus === "fallback"
      ? "매체 대체값"
      : kpi.ga4RevenueStatus === "mixed"
        ? "일부 대체"
        : "실측";

  const fmtDelta = (val: number | null) =>
    val !== null ? `${val > 0 ? "+" : ""}${val}%` : "N/A";

  const comp = report.periodComparison;
  const compNoticeHtml = comp.comparable
    ? ""
    : `<div class="notice" style="background:#fffbeb;border-color:#fde68a;color:#92400e;margin-top:8px;"><strong>비교 불가 (N/A):</strong> ${esc(comp.incomparableReason ?? "요청 기간의 전체 날짜 범위가 충족되지 않아 증감률을 산출하지 않았습니다.")}</div>`;

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <title>${esc(report.title)} — AdPilot AX</title>
  <style>
    body { font-family: 'Pretendard', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #121716; margin: 0; padding: 36px; background: #ffffff; line-height: 1.55; }
    .header { border-bottom: 2px solid #121716; padding-bottom: 16px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-end; }
    .brand { font-size: 12px; font-weight: 700; color: #007e60; letter-spacing: 0.06em; text-transform: uppercase; }
    h1 { font-size: 22px; margin: 6px 0 4px; color: #121716; }
    .meta { font-size: 12px; color: #45504d; }
    .notice { background: #f4f8f6; border: 1px solid #cde0d8; color: #121716; padding: 10px 14px; border-radius: 6px; font-size: 12px; margin-bottom: 20px; }
    h2 { font-size: 15px; margin: 24px 0 10px; border-left: 3px solid #007e60; padding-left: 10px; color: #121716; }
    .summary { background: #f8faf9; border: 1px solid #dee3e2; border-radius: 6px; padding: 14px 16px; font-size: 13.5px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-top: 12px; }
    .comp-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-top: 10px; }
    .kpi-card { border: 1px solid #dee3e2; border-radius: 6px; padding: 12px; }
    .kpi-label { font-size: 11px; color: #737e7b; }
    .kpi-value { font-size: 17px; font-weight: 700; margin-top: 4px; color: #121716; }
    .kpi-sub { font-size: 11px; color: #737e7b; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
    th, td { border: 1px solid #dee3e2; padding: 8px 10px; text-align: left; }
    th { background: #f8faf9; font-weight: 600; color: #45504d; }
    .badge { padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; }
    .badge.critical { background: #fee2e2; color: #b91c1c; }
    .badge.high { background: #ffedd5; color: #c2410c; }
    .badge.medium { background: #fef3c7; color: #a16207; }
    ul { margin: 8px 0; padding-left: 20px; font-size: 13px; }
    li { margin-bottom: 6px; }
    .footer { margin-top: 32px; border-top: 1px solid #dee3e2; padding-top: 12px; font-size: 11px; color: #737e7b; display: flex; justify-content: space-between; }
    @media print { body { padding: 16px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">AdPilot AX · Automated Performance Report</div>
      <h1>${esc(report.title)}</h1>
      <div class="meta">분석 기간: ${esc(report.periodLabel)} · 생성 시각: ${esc(report.generatedAt.slice(0, 19).replace("T", " "))} UTC</div>
    </div>
    <div class="meta">데이터 소스: <strong>${report.dataSourceMode === "demo" ? "DEMO DATA (90일 시뮬레이션)" : "사용자 업로드 데이터"}</strong></div>
  </div>

  <div class="notice">
    본 리포트는 AdPilot AX 자동화 파이프라인에서 결정론적 지표 계산 및 통계 이상 탐지 엔진을 통해 생성되었습니다. 실제 광고 계정 변경은 담당자 검토 및 승인 후 집행해야 합니다.
  </div>

  <h2>1. Executive Summary</h2>
  <div class="summary">${esc(report.executiveSummary)}</div>

  <h2>2. 핵심 성과 지표 (KPI)</h2>
  <div class="kpi-grid">
    <div class="kpi-card"><div class="kpi-label">총 광고비 (Spend)</div><div class="kpi-value">${formatKRW(kpi.spend)}</div></div>
    <div class="kpi-card"><div class="kpi-label">광고 매출 (Revenue)</div><div class="kpi-value">${formatKRW(kpi.revenue)}</div><div class="kpi-sub">GA4 매출 ${formatKRW(kpi.ga4Revenue)} (${esc(ga4RevTag)})</div></div>
    <div class="kpi-card"><div class="kpi-label">ROAS (목표 ${kpi.targetRoas}%)</div><div class="kpi-value">${kpi.roas ?? "—"}%</div></div>
    <div class="kpi-card"><div class="kpi-label">CPA (목표 ${formatKRW(kpi.targetCpa)})</div><div class="kpi-value">${formatKRW(kpi.cpa)}</div></div>
    <div class="kpi-card"><div class="kpi-label">노출 수 (Impressions)</div><div class="kpi-value">${formatNumber(kpi.impressions)}</div></div>
    <div class="kpi-card"><div class="kpi-label">클릭 수 / CTR</div><div class="kpi-value">${formatNumber(kpi.clicks)} (${kpi.ctr ?? "—"}%)</div></div>
    <div class="kpi-card"><div class="kpi-label">전환 수 / CVR</div><div class="kpi-value">${formatNumber(kpi.conversions)}건 (${kpi.cvr ?? "—"}%)</div></div>
    <div class="kpi-card"><div class="kpi-label">GA4 전환 / 괴리율</div><div class="kpi-value">${formatNumber(kpi.ga4Conversions)}건</div><div class="kpi-sub">${esc(ga4ConvTag)}</div></div>
  </div>

  <h2>3. 기간별 성과 비교 (${esc(comp.previousPeriodLabel)} 대비)</h2>
  ${compNoticeHtml}
  <div class="comp-grid">
    <div class="kpi-card"><div class="kpi-label">광고비 변화</div><div class="kpi-value">${fmtDelta(comp.spendChangePct)}</div></div>
    <div class="kpi-card"><div class="kpi-label">매출 변화</div><div class="kpi-value">${fmtDelta(comp.revenueChangePct)}</div></div>
    <div class="kpi-card"><div class="kpi-label">ROAS 변화</div><div class="kpi-value">${fmtDelta(comp.roasChangePct)}</div></div>
    <div class="kpi-card"><div class="kpi-label">CPA 변화</div><div class="kpi-value">${fmtDelta(comp.cpaChangePct)}</div></div>
    <div class="kpi-card"><div class="kpi-label">전환 수 변화</div><div class="kpi-value">${fmtDelta(comp.conversionsChangePct)}</div></div>
  </div>

  <h2>4. 매체별 성과 비교</h2>
  <table>
    <thead>
      <tr><th>매체</th><th>광고비</th><th>매출</th><th>ROAS</th><th>CPA</th><th>CTR</th><th>전환 수</th></tr>
    </thead>
    <tbody>${channelRows}</tbody>
  </table>

  <h2>5. 이상 탐지 및 세팅 검수 요약 (${report.auditSummary.totalCampaigns === 0 ? "설정 미검수: 데이터 없음" : `세팅 오류 ${report.auditSummary.errorCount}건 / 경고 ${report.auditSummary.warningCount}건`})</h2>
  <table>
    <thead>
      <tr><th>발생일</th><th>심각도</th><th>캠페인</th><th>지표</th><th>탐지 근거</th></tr>
    </thead>
    <tbody>${anomalyRows}</tbody>
  </table>

  <h2>6. 성과 변화 원인 가설</h2>
  <ul>${report.hypotheses.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>

  <h2>7. 우선순위별 개선안</h2>
  <table>
    <thead>
      <tr><th>우선순위</th><th>영역</th><th>권장 조치</th><th>근거</th></tr>
    </thead>
    <tbody>${actionRows}</tbody>
  </table>

  <h2>8. 후속 확인 사항</h2>
  <ul>${report.followUpChecks.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>

  <div class="footer">
    <span>AdPilot AX — Business Analytics Research &amp; Decision Support System</span>
    <span>Report ID: ${esc(report.id)}</span>
  </div>
</body>
</html>`;
}
