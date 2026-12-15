"use client";

import React from "react";
import { Printer, BookOpen } from "lucide-react";
import { getResearchSummary } from "@/lib/research-metrics";

export function ResearchReportTab() {
  const {
    metadata,
    anomalyDetection,
    budgetOptimization,
    abTesting,
    models,
    independentValidation: indVal,
    tsProductionValidation: tsVal,
    bestForecast,
    agents,
  } = getResearchSummary();

  const ewma = models.ewmaOnly;
  const hybridV1 = models.hybridV1;
  const ewmaHybridV2 = models.ewmaV2;
  const iso = models.isoForest;
  const zscore = models.zScore;
  const agentB = agents.b;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="ax-card p-6 space-y-6 text-xs leading-relaxed text-[#45504d]">
      {/* 표지 헤더 */}
      <div className="border-b border-[#dee3e2] pb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="sharp-badge-dark">
            <BookOpen className="w-3 h-3 text-[#bef759]" />
            Business Analytics Independent Research Report · AdPilot AX
          </span>
          <h2 className="text-lg font-bold text-[#121716] mt-2">
            머신러닝과 LLM 에이전트를 활용한 디지털 광고 성과 분석 및 운영 의사결정 자동화 시스템
          </h2>
          <p className="text-xs text-[#737e7b] mt-0.5 italic">
            Machine Learning and LLM Agent-Based Decision Support System for Digital Advertising Operations
          </p>
          <p className="text-[11px] text-[#737e7b] mt-2">
            ※ 본 보고서는 공식 학교 과제, 학위 논문, 또는 기업 고객사 프로젝트가 아니라, 대학원 비즈니스 애널리틱스 전공 지식을 디지털 광고 운영 문제에 적용한 개인 연구·개발 결과물입니다. (모든 수치는 <code>src/data/research-results.json</code>에서 동적 로드)
          </p>
        </div>
        <button
          onClick={handlePrint}
          className="sharp-btn-primary print:hidden"
        >
          <Printer className="w-3.5 h-3.5 text-[#bef759]" />
          보고서 인쇄 / PDF 저장
        </button>
      </div>

      {/* 1. 연구 배경 및 목적 */}
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold text-slate-900">1. 연구 배경 및 목적</h3>
        <p>
          대학원에서 학습한 데이터 분석, 머신러닝, 통계적 가설검정 및 수리적 최적화 방법론을 디지털 광고 운영이라는 실제 비즈니스 문제에 적용하고, 분석 결과를 AI 에이전트 및 업무 자동화 시스템과 결합하여 광고 운영 담당자의 반복 업무와 의사결정을 지원하는 것이 본 연구의 배경이다. 디지털 광고 생태계에서 매체 AI(Google PMax, Meta Advantage+ 등)가 타겟팅과 입찰을 상당 부분 자동화함에 따라 운영자의 핵심 역량은 <strong>① 데이터 이상 및 트래킹 오류의 조기 차단</strong>, <strong>② 정량적 시계열 성과 예측과 제약 조건 하 예산 최적화</strong>, <strong>③ 통계적으로 검증된 소재 개선과 신속한 의사결정 지원</strong>으로 이동하고 있다. 본 프로젝트(AdPilot AX)는 이상 탐지 6종, 시계열 성과 예측 4종, 비선형 수리 최적화(SciPy SLSQP), 통계적 가설검정(Two-Proportion Z-test), 그리고 결정론적 도구 호출(Tool-Calling) 기반 AI 에이전트를 단일 웹 시스템으로 통합하고, 데이터 누수 없는 실험 설계로 성능을 정량 검증한다.
        </p>
      </section>

      {/* 2. 연구 질문 */}
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold text-slate-900">2. 연구 질문 (Research Questions)</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>RQ1 (이상 탐지):</strong> 계절성·추세 및 다양한 강도의 이상이 혼재된 멀티채널 광고 시계열에서 통계적 방법(Z-Score, IQR, EWMA), 비지도 학습(Isolation Forest), 도메인 규칙 결합 모델(Hybrid)은 정밀도·재현율·오탐률·이상 유형별 탐지력에서 어떤 차이를 보이는가?</li>
          <li><strong>RQ2 (성과 예측):</strong> 예측 시점(t-1 이하)에 확보 가능한 과거 실적 및 사전 계획 변수만으로 시계열 Rolling Backtest를 수행할 때, 선형·트리 앙상블 모델(Linear Regression, Random Forest, XGBoost)은 이동평균 Baseline 대비 어느 수준의 예측력(MAE, RMSE, R²)을 달성하는가?</li>
          <li><strong>RQ3 (예산 최적화):</strong> 매체별 수확체감 반응함수와 현실적 예산·ROAS 제약조건 하에서 SciPy SLSQP 비선형 최적화는 균등 배분 및 기존 배분 대비 기대 매출을 얼마나 개선하는가?</li>
          <li><strong>RQ4 (AI 에이전트 신뢰성):</strong> 결정론적 분석 도구를 결합한 에이전트 아키텍처는 광고 운영 질의에서 수치 정확도와 근거 일치율을 어떻게 보장하며, 외부 LLM API 미연동 시 평가 경계를 어떻게 투명하게 통제할 수 있는가?</li>
        </ul>
      </section>

      {/* 3. 기존 광고 운영 업무의 문제점 */}
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold text-slate-900">3. 기존 광고 운영 업무의 문제점</h3>
        <p>
          실무 환경에서는 4개 이상 매체의 일별 데이터를 수동 취합하고 단순 임계값에 의존해 이상을 점검하기 때문에 ① 주말·월초 계절성에 의한 오경보(False Positive) 누적, ② 매체 전환 스크립트 누락(GA4와 불일치) 발견 지연으로 인한 매체 AI 학습 훼손, ③ 감(직관) 기반 예산 배분 및 비무작위 관찰 데이터의 섣부른 인과 단정, ④ 일반 LLM 챗봇에 원시 표를 투입할 때 발생하는 산술 환각(Hallucination) 문제가 반복된다.
        </p>
      </section>

      {/* 4. 데이터 구조 및 데이터 생성 방법 */}
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold text-slate-900">4. 데이터 구조 및 데이터 생성 방법</h3>
        <p>
          본 연구는 외부 고객사의 비공개 실측 데이터가 아닌, 완전한 재현성을 보장하는 <strong>다중 시드 확장 시뮬레이션 데이터셋</strong>(<code className="px-1 bg-slate-100 rounded">research/data_generator.py</code>)을 사용했다. 5개 독립 시드(<span className="font-mono">{metadata.randomSeeds.join(", ")}</span>) × 180일 × 9개 캠페인(4개 매체)으로 총 8,100 캠페인-일자 레코드를 생성했다. 정상 구간에는 캠페인별 선형 추세, 주말 효과(+11%), 월초 급여/프로모션 효과(+8%), 30일 주기 사인파 계절성 및 이분산 노이즈를 부여했고, Validation(Day 91–135)과 Holdout Test(Day 136–180)에는 6종 이상 유형을 약/중/강(mild/moderate/severe) 강도로 독립 배치했다.
        </p>
      </section>

      {/* 5. 분석 방법론 */}
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold text-slate-900">5. 분석 방법론</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>이상 탐지 6종:</strong> Rolling 14일 Z-Score, Rolling 21일 IQR, 정상 관측만 반영하는 강건 EWMA 제어 차트, 7개 다변량 피처 기반 Isolation Forest(<code className="px-1 bg-slate-100 rounded">scikit-learn {metadata.libraries["scikit-learn"]}</code>), Legacy Hybrid v1(Z-Score+규칙), 강건 EWMA+도메인 규칙 결합 <strong>EWMA-Hybrid v2</strong>.</li>
          <li><strong>시계열 성과 예측 4종:</strong> 7일 Moving Average Baseline, Ridge Linear Regression, Random Forest, XGBoost(<code className="px-1 bg-slate-100 rounded">xgboost {metadata.libraries.xgboost}</code>). 당일(t) 실적 변수는 완전 배제.</li>
          <li><strong>예산 배분 수리 최적화:</strong> 매체별 주간 정상 구간에 Power-law 수확체감 함수(R_i(b) = α_i · b^β_i)를 적합(Empirical Bayes 수축 + 부트스트랩 B=200 신뢰구간)한 뒤 비중 스케일링·해석적 Gradient·7-Start <code className="px-1 bg-slate-100 rounded">SciPy {metadata.libraries.scipy}</code> SLSQP로 제약 최적화.</li>
          <li><strong>통계적 A/B 검정:</strong> <code className="px-1 bg-slate-100 rounded">statsmodels {metadata.libraries.statsmodels}</code> 양측 Two-Proportion Z-Test, 95% 신뢰구간, Cohen&apos;s h, NormalIndPower 기반 검정력 및 필요 표본 수 분석.</li>
        </ul>
      </section>

      {/* 6. 시스템 아키텍처 */}
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold text-slate-900">6. 시스템 아키텍처</h3>
        <p>
          AdPilot AX는 <strong>오프라인 재현 연구 파이프라인(Python: research/run_all_experiments.py → JSON 내보내기)</strong>과 <strong>실시간 웹 의사결정 지원 앱(Next.js 15 + TypeScript + Recharts + API Routes)</strong>의 이중 계층으로 구성된다. 웹 앱은 사용자가 업로드한 CSV/Excel에 대해 실시간 지표 계산, EWMA-Hybrid v2 이상 탐지, 10종 세팅 검수, 실시간 A/B 통계 검정, 결정론적 Tool-Calling AI 에이전트를 수행한다.
        </p>
      </section>

      {/* 7. 실험 설계 및 평가 기준 */}
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold text-slate-900">7. 실험 설계 및 평가 기준 (데이터 누수 방지)</h3>
        <p>
          이상 탐지는 엄격한 시간순 3분할(Train Day 1–90 / Validation Day 91–135 / Holdout Test Day 136–180)을 적용하여 모든 임계값과 Isolation Forest 컷오프를 Validation에서만 결정한 뒤 Holdout Test(총 {anomalyDetection.experimentSetup.evaluatedTestCampaignDaysTotal.toLocaleString()} 캠페인-일자)에서 단 1회 평가했다. 성과 예측은 5-Fold Expanding-Window Rolling Origin Backtest(총 70일 out-of-sample)로 MAE, RMSE, MAPE, R²를 측정했다.
        </p>
      </section>

      {/* 8. 실제 실험 결과 */}
      <section className="space-y-2">
        <h3 className="text-sm font-bold text-[#121716]">8. 실제 실험 결과 (Python {metadata.pythonVersion} · 총 실행 {metadata.totalExperimentSeconds}초)</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 tabular-nums">
          <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2] space-y-1">
            <div className="font-bold text-[#121716]">8.1 이상 탐지 (Holdout Test, 5-Seed 평균 &amp; 독립 3-Seed 검증)</div>
            <div>• <strong>EWMA-Hybrid v2 (채택):</strong> F1 {ewmaHybridV2.f1Mean}% (P {ewmaHybridV2.precisionMean}%, R {ewmaHybridV2.recallMean}%, FPR {ewmaHybridV2.fprMean}%, {ewmaHybridV2.runtimeMsMean}ms)</div>
            <div>• <strong>EWMA 단독:</strong> F1 {ewma.f1Mean}% (P {ewma.precisionMean}%, R {ewma.recallMean}%, FPR {ewma.fprMean}%, {ewma.runtimeMsMean}ms)</div>
            <div>• <strong>Legacy Hybrid v1:</strong> F1 {hybridV1.f1Mean}% (P {hybridV1.precisionMean}%, R {hybridV1.recallMean}%, FPR {hybridV1.fprMean}%, {hybridV1.runtimeMsMean}ms)</div>
            <div>• <strong>Isolation Forest / Z-Score:</strong> F1 {iso.f1Mean}% / {zscore.f1Mean}%</div>
            <div>• <strong>독립 3-Seed Python 연구 검증 (Macro):</strong> EWMA-Hybrid v2 F1 {indVal.v2.f1Mean}% vs v1 {indVal.v1.f1Mean}% ({indVal.f1GainPctPt >= 0 ? "+" : ""}{indVal.f1GainPctPt}%p)</div>
            <div>• <strong>TS 실시간 운영 엔진 독립 실측 (Parity {tsVal.coreParityAgreementPct}%):</strong> 전체 합산(Micro) F1 {tsVal.microPooled.f1}% (FPR {tsVal.microPooled.fpr}%) · 3-시드 평균(Macro) F1 {tsVal.macroSeedMean.f1}% (FPR {tsVal.macroSeedMean.fpr}%)</div>
          </div>
          <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2] space-y-1">
            <div className="font-bold text-[#121716]">8.2 성과 예측 · SLSQP 최적화 · 에이전트</div>
            <div>• <strong>Spend / Conversions 최고:</strong> {bestForecast.spend.model} (R²={bestForecast.spend.r2}) / {bestForecast.conversions.model} (R²={bestForecast.conversions.r2})</div>
            <div>• <strong>Revenue / ROAS 최고:</strong> {bestForecast.revenue.model} (R²={bestForecast.revenue.r2}) / {bestForecast.roas.model} (R²={bestForecast.roas.r2})</div>
            <div>• <strong>SciPy SLSQP (Scaled+Grad, {budgetOptimization.problemFormulation.multiStartLogs.length}/{budgetOptimization.problemFormulation.multiStartLogs.length} 수렴):</strong> 모형 내 기대 매출 기존 대비 <strong className="text-[#007e60]">+{budgetOptimization.liftSummary.simulatedRevenueDiffVsBaselinePct}%</strong>, 매출 비례 대비 <strong className="text-[#007e60]">+{budgetOptimization.liftSummary.simulatedRevenueDiffVsProportionalPct}%</strong>, 균등 대비 <strong className="text-[#007e60]">+{budgetOptimization.liftSummary.simulatedRevenueDiffVsEqualPct}%</strong> (실제 성과 보장 아님)</div>
            <div>• <strong>AI 에이전트 실측:</strong> 방식 B 수치 정확도 <strong>{agentB.numericAccuracyPct}%</strong>, 근거 일치 <strong>{agentB.evidenceAlignmentPct}%</strong>, 도구 선택 <strong>{agentB.toolSelectionAccuracyPct}%</strong> ({agentB.avgLatencyMs}ms) / 방식 A·C <strong>NOT_EXECUTED</strong></div>
          </div>
        </div>
      </section>

      {/* 9. 결과 해석 */}
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold text-[#121716]">9. 결과 해석</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>단변량 vs 다변량 결합의 실증 효과:</strong> 단독 EWMA는 CPA_RISE({ewma.recallByType.CPA_RISE}%)에 강했으나 복합 이상(ABNORMAL_CLICK_CVR)에서 {ewma.recallByType.ABNORMAL_CLICK_CVR}%에 그쳤다. 이를 결합한 <strong>EWMA-Hybrid v2</strong>는 5-Seed F1 {ewmaHybridV2.f1Mean}%와 독립 3-Seed 검증 F1 {indVal.v2.f1Mean}%(+{indVal.f1GainPctPt}%p)로 두 장점을 모두 확보하여 실시간 운영 모델로 채택되었다.</li>
          <li><strong>비율 지표(ROAS) 예측의 본질적 난이도:</strong> 광고비(R²={bestForecast.spend.r2})는 사전 계획 예산과 Lag 변수가 강하게 설명하지만, ROAS(R²={bestForecast.roas.r2})는 분자(전환 매출의 포아송 변동)와 분모(경매 지출)의 노이즈가 결합되어 예측 분산이 커짐이 실증되었다.</li>
          <li><strong>A/B 테스트 통계 검정:</strong> 90일 샘플 소재 쌍 {abTesting.campaignCreativeComparisons.length}개 중 대부분은 동일 캠페인 내 무작위 배정이 아닌 관찰 데이터이며, 작은 효과 크기(Cohen&apos;s h &lt; 0.05)에서는 검정력 80% 달성에 매우 큰 표본이 필요함을 확인했다.</li>
        </ul>
      </section>

      {/* 10. 비즈니스 의사결정에 대한 시사점 */}
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold text-slate-900">10. 비즈니스 의사결정에 대한 시사점</h3>
        <p>
          광고 운영 실무에서는 단일 모델보다 <strong>강건 EWMA(추세·단변량 민감도) + 도메인 규칙(전환 0건/GA4 괴리/복합 클릭 이상)</strong>의 결합이 가장 높은 실용적 ROI를 제공한다. 또한 LLM을 광고 의사결정에 도입할 때는 산술 계산을 결정론적 도구로 분리하고, 실제 집행 변경은 담당자 승인(Human-in-the-Loop)으로 통제하는 아키텍처가 운영 사고를 방지하는 핵심 조건이다.
        </p>
      </section>

      {/* 11. 연구의 한계 */}
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold text-slate-900">11. 연구의 한계</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>합성 시뮬레이션 데이터 기반:</strong> 본 연구의 모든 정량 실험은 다중 시드 시뮬레이션 데이터에서 수행되었으며, 실제 기업 광고 계정의 비정상 이벤트(경쟁사 대규모 프로모션, 플랫폼 장애, 재고 품절)를 완전히 대변하지 못한다.</li>
          <li><strong>Live LLM 비교 미실행:</strong> 평가 환경에 외부 유료 API 키가 없어 방식 A(일반 LLM)와 방식 C(Live LLM 결합)의 실제 토큰 비용·환각률 정량 측정은 미실행 상태(NOT_EXECUTED)로 남겨두었다.</li>
          <li><strong>예산 최적화의 정적 가정:</strong> 매체 간 크로스채널 시너지(예: Meta 인지도가 네이버 브랜드 검색량에 미치는 이월 효과, Adstock)는 본 Power-law 모형에 포함되지 않았다.</li>
          <li><strong>관찰 데이터 A/B 한계:</strong> 무작위 배정(RCT)이 없는 소재 성과 비교는 선택 편향(Selection Bias)을 포함하므로 인과 추론으로 확장할 수 없다.</li>
        </ul>
      </section>

      {/* 12. 향후 발전 방향 */}
      <section className="space-y-1.5">
        <h3 className="text-sm font-bold text-slate-900">12. 향후 발전 방향</h3>
        <p>
          향후 ① Adstock 및 Hill 포화 함수를 결합한 베이지안 MMM(Media Mix Modeling) 기반 동적 예산 최적화, ② 강건 EWMA와 도메인 규칙을 통합한 Hybrid v2 이상 탐지 엔진 고도화, ③ 실제 Google/Meta/Naver API 및 GA4 BigQuery Export 연동, ④ 실제 OpenAI/Claude/Gemini API 키를 투입한 3방식 Live LLM 벤치마크(수치 환각률·비용 대비 효용 비교) 수행을 계획한다.
        </p>
      </section>

      {/* 13. 실제 참고문헌 및 출처 */}
      <section className="space-y-1.5 border-t border-slate-200 pt-4">
        <h3 className="text-sm font-bold text-slate-900">13. 참고문헌 및 출처 (References)</h3>
        <ol className="list-decimal pl-5 space-y-1 text-[11.5px] text-slate-600">
          <li>Liu, F. T., Ting, K. M., &amp; Zhou, Z.-H. (2008). Isolation Forest. <em>2008 Eighth IEEE International Conference on Data Mining (ICDM)</em>, 413–422.</li>
          <li>Montgomery, D. C. (2019). <em>Introduction to Statistical Quality Control</em> (8th ed.). Wiley. (EWMA Control Charts)</li>
          <li>Chen, T., &amp; Guestrin, C. (2016). XGBoost: A Scalable Tree Boosting System. <em>Proceedings of the 22nd ACM SIGKDD International Conference on Knowledge Discovery and Data Mining</em>, 785–794.</li>
          <li>Jin, Y., Wang, Y., Sun, Y., Chan, D., &amp; Koehler, J. (2017). Bayesian Methods for Media Mix Modeling with Carryover and Shape Effects. <em>Google Research Technical Report</em>.</li>
          <li>Kraft, D. (1988). A software package for sequential quadratic programming. <em>DFVLR-FB 88-28</em> (SciPy SLSQP algorithm).</li>
          <li>Cohen, J. (1988). <em>Statistical Power Analysis for the Behavioral Sciences</em> (2nd ed.). Lawrence Erlbaum Associates. (Cohen&apos;s h &amp; Power Analysis)</li>
          <li>Schick, T., Dwivedi-Yu, J., Dessì, R., Raileanu, R., Lomeli, M., Zettlemoyer, L., Cancedda, N., &amp; Scialom, T. (2023). Toolformer: Language Models Can Teach Themselves to Use Tools. <em>Advances in Neural Information Processing Systems (NeurIPS 2023)</em>.</li>
          <li>Kohavi, R., Tang, D., &amp; Xu, Y. (2020). <em>Trustworthy Online Controlled Experiments: A Practical Guide to A/B Testing</em>. Cambridge University Press.</li>
        </ol>
      </section>
    </div>
  );
}
