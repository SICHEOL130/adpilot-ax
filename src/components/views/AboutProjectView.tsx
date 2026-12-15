"use client";

import React from "react";
import {
  CheckCircle2,
  Cpu,
  Layers,
  Workflow,
  GitBranch,
  AlertCircle,
  BookOpen,
  ShieldCheck,
} from "lucide-react";
import { getResearchSummary } from "@/lib/research-metrics";

export function AboutProjectView() {
  const summary = getResearchSummary();
  const {
    metadata,
    budgetOptimization,
    agentEvaluation,
    models,
    independentValidation: indVal,
    bestForecast,
    agents,
    tsProductionValidation,
  } = summary;
  const ewmaV2 = models.ewmaV2;
  const bestSpendForecast = bestForecast.spend;
  const agentDeterministic = agents.b;

  const techStack = [
    {
      layer: "Frontend & Full-stack",
      tech: "Next.js 15 (App Router), TypeScript, Tailwind CSS, Recharts, SheetJS",
      reason:
        "UI와 분석·에이전트 API 라우트를 단일 프로젝트로 통합해 별도 설치나 회원가입 없이 브라우저에서 즉시 연구 결과와 운영 자동화 기능을 체험할 수 있습니다.",
    },
    {
      layer: "Python ML · Optimization · Statistics",
      tech: `Python ${metadata.pythonVersion}, numpy ${metadata.libraries.numpy}, pandas ${metadata.libraries.pandas}, scipy ${metadata.libraries.scipy}, scikit-learn ${metadata.libraries["scikit-learn"]}, xgboost ${metadata.libraries.xgboost}, statsmodels ${metadata.libraries.statsmodels}`,
      reason:
        "이상 탐지 6종, 5-Fold Rolling Backtest 성과 예측 4종, SciPy SLSQP 수리 최적화, statsmodels A/B 검정을 고정 버전(research/requirements.lock.txt)으로 재현 가능하게 구현했습니다.",
    },
    {
      layer: "AI Agent Architecture",
      tech: "Deterministic Tool-Calling (8종 도구) + OpenAI/Gemini/Anthropic 선택 연동",
      reason:
        "지표 계산·기간 비교·이상 탐지는 결정론적 코드 도구로 분리해 수치 환각을 차단하고, 기본 데모 모드와 선택적 LLM 해석 모드를 명확히 구분합니다.",
    },
    {
      layer: "Automation & Verification",
      tech: "내장 워크플로우 엔진, n8n JSON 4종, Vitest (정확성·Parity·에이전트 테스트)",
      reason:
        "웹 내 즉시 실행과 실제 n8n Import를 모두 지원하며, Python 연구 엔진과 TypeScript 운영 엔진의 일치율(Parity) 및 날짜·매체·지표 정확성을 자동화 테스트로 검증했습니다.",
    },
  ];

  return (
    <div className="space-y-5 max-w-5xl">
      {/* 1. 비즈니스 애널리틱스 전공 연계 개인 연구 프로젝트 에디토리얼 헤더 (Sharp) */}
      <div className="ax-card overflow-hidden">
        <div className="p-6 space-y-3 bg-[#fcfdfd] border-l-4 border-l-[#bef759]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="sharp-badge-dark">
              비즈니스 애널리틱스 전공 연계 개인 연구 프로젝트
            </span>
            <span className="ax-index-label">ADPILOT AX · RESEARCH DOSSIER</span>
          </div>
          <h2 className="text-xl sm:text-[22px] font-bold tracking-tight text-[#121716] leading-snug">
            머신러닝과 LLM 에이전트를 활용한 디지털 광고 성과 분석 및 운영 의사결정 자동화 시스템
          </h2>
          <p className="text-xs text-[#737e7b] italic">
            Machine Learning and LLM Agent-Based Decision Support System for Digital Advertising Operations
          </p>
          <p className="text-xs sm:text-[13px] text-[#45504d] leading-relaxed pt-1">
            대학원에서 공부한 데이터 분석, 머신러닝, 통계적 가설검정 및 수리적 최적화 방법론을 실제 비즈니스 문제에 적용하고,
            분석 결과를 AI 에이전트 및 업무 자동화 시스템과 결합하여 광고 운영 담당자의 반복 업무와 의사결정을 지원할 수 있는 시스템을 개발하고자 했습니다.{" "}
            <strong className="text-[#121716]">
              본 프로젝트는 공식 학교 과제, 학위 논문, 또는 실제 기업 고객사 프로젝트가 아닌 개인 연구·개발 프로젝트입니다.
            </strong>
          </p>
        </div>
      </div>

      {/* 2. 프로젝트 개발 배경 및 해결하고자 한 업무 문제 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="ax-card p-4 space-y-2">
          <h3 className="text-sm font-semibold text-[#121716] flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-[#007e60]" />
            1. 연구 배경 및 해결하려는 비즈니스 문제
          </h3>
          <ul className="text-xs text-[#45504d] space-y-1.5 list-disc pl-4 leading-relaxed">
            <li>4개 매체(Google·Meta·네이버·카카오) 수동 취합과 단순 임계값 점검으로 인한 계절성 오경보 및 트래킹 누락 발견 지연</li>
            <li>집행 전 세팅 오류(일정 역전, 중복명, UTM 누락, 가격 불일치, 금칙어)의 수동 검수 한계</li>
            <li>직관에 의존한 매체별 예산 배분 및 비무작위 관찰 데이터의 섣부른 인과 단정</li>
            <li>원시 데이터를 일반 LLM에 직접 입력할 때 발생하는 수치 환각(Hallucination) 리스크</li>
          </ul>
        </div>

        <div className="ax-card p-4 space-y-2">
          <h3 className="text-sm font-semibold text-[#121716] flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-[#007e60]" />
            2. 분석 방법론 및 AI 에이전트 아키텍처
          </h3>
          <ul className="text-xs text-[#45504d] space-y-1.5 list-disc pl-4 leading-relaxed">
            <li><strong>시간 누수 차단 설계:</strong> Train/Validation/Holdout Test 3분할 및 5-Fold Expanding-Window Rolling Backtest</li>
            <li><strong>연구 → 운영 연결:</strong> 독립 3시드 검증으로 선정된 <code>EWMA-Hybrid v2</code>를 실시간 Diagnostics 기본 엔진으로 이식</li>
            <li><strong>계산과 해석 분리:</strong> 8종 결정론적 분석 도구로 수치를 산출하고, 실제 예산·입찰 변경은 담당자 승인형(Human-in-the-Loop)으로 통제</li>
            <li><strong>입력·범위 정확성 검증:</strong> 존재하지 않는 날짜, 시작·종료일 역전, 데이터 미보유 기간, 미존재 캠페인 및 미분리 세부 매체(인스타그램·페이스북 등)에 대한 임의 분석 차단</li>
          </ul>
        </div>
      </div>

      {/* 3. 실험 설계와 실제 측정 결과 (Python 연구 vs TS 운영 엔진 명확 구분 · JSON 동적 로드) */}
      <div className="ax-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#121716] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#007e60]" />
            3. 실험 설계 및 실제 측정 결과 (연구 JSON 동적 연동)
          </h3>
          <span className="text-[10.5px] font-mono text-[#737e7b]">
            Source: research-results.json · ts-production-validation.json
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
          <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
            <div className="text-[#737e7b] font-medium">Python 연구 이상탐지 (5-Seed)</div>
            <div className="text-base font-bold text-[#007e60] mt-1">
              EWMA-Hybrid v2 F1 {ewmaV2.f1Mean}%
            </div>
            <div className="text-[11px] text-[#737e7b] mt-0.5">
              독립 3-Seed F1 {indVal.comparison[1].f1Mean}% (v1 대비 +{indVal.f1GainPctPt}%p, FPR {indVal.comparison[1].fprMean}%)
            </div>
          </div>

          <div className="p-3 rounded-[6px] bg-[#eef7f4]/60 border border-[#b7ded2]">
            <div className="text-[#007e60] font-medium">TS 운영 엔진 독립 실측 (전체 합산)</div>
            <div className="text-base font-bold text-[#121716] mt-1">
              F1 {tsProductionValidation.microPooled.f1}% · FPR {tsProductionValidation.microPooled.fpr}%
            </div>
            <div className="text-[11px] text-[#45504d] mt-0.5">
              3-시드 평균(Macro) F1 {tsProductionValidation.macroSeedMean.f1}% · Python 시드 평균({indVal.v2.f1Mean}%)과 구분 표기 · Parity {tsProductionValidation.coreParityAgreementPct}%
            </div>
          </div>

          <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
            <div className="text-[#737e7b] font-medium">시계열 예측 &amp; SLSQP 최적화</div>
            <div className="text-base font-bold text-[#121716] mt-1">
              {bestSpendForecast.model} Spend R² {bestSpendForecast.r2}
            </div>
            <div className="text-[11px] text-[#737e7b] mt-0.5">
              SLSQP {budgetOptimization.problemFormulation.multiStartLogs.length}/{budgetOptimization.problemFormulation.multiStartLogs.length} 다중 초기값 수렴 (편차 {budgetOptimization.problemFormulation.multiStartSpreadKrw}원, 비례 대비 +{budgetOptimization.liftSummary.simulatedRevenueDiffVsProportionalPct}%)
            </div>
          </div>

          <div className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
            <div className="text-[#737e7b] font-medium">AI 에이전트 실측 ({agentEvaluation.questionCount}문항)</div>
            <div className="text-base font-bold text-[#121716] mt-1">
              수치 {agentDeterministic.numericAccuracyPct}% · 근거 {agentDeterministic.evidenceAlignmentPct}%
            </div>
            <div className="text-[11px] text-[#737e7b] mt-0.5">
              실제 도구 실행 {agentDeterministic.avgLatencyMs}ms · 방식 A·C는 API 미설정으로 NOT_EXECUTED
            </div>
          </div>
        </div>
      </div>

      {/* 4. 자동화 워크플로우 & 보안/공개 데모 안전성 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="ax-card p-4 space-y-2">
          <h3 className="text-sm font-semibold text-[#121716] flex items-center gap-1.5">
            <Workflow className="w-4 h-4 text-[#007e60]" />
            4. 자동화 워크플로우 및 n8n 연동
          </h3>
          <p className="text-xs text-[#45504d] leading-relaxed">
            일간 모니터링·이상탐지·리포트, 캠페인 10종 세팅 QA, 소재 피로도 교체·검수, 긴급 성과 급락 알림 초안 등
            4개 파이프라인을 웹 내 즉시 실행하고 실행 시간·처리 건수를 로깅합니다. 동일한 흐름을 실제 n8n에 Import 가능한
            JSON 4종(<code>automations/n8n/</code>)으로 함께 제공합니다.
          </p>
        </div>

        <div className="ax-card p-4 space-y-2">
          <h3 className="text-sm font-semibold text-[#121716] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#007e60]" />
            5. 데이터 처리 투명성 및 무료 배포 구조
          </h3>
          <p className="text-xs text-[#45504d] leading-relaxed">
            본 시스템은 실제 광고 매체 API나 고객사 계정과 연동되지 않은 연구·개발 프로젝트로, 기본 제공 데이터에
            <code>DEMO DATA</code>를 상시 표기합니다. GitHub Free + Vercel Hobby 무료 요금제만으로 별도 유료 DB나 외부 API 키 없이
            <code>ENABLE_LIVE_LLM=false</code> 기본 데모 모드로 전체 핵심 기능을 체험할 수 있습니다.
          </p>
        </div>
      </div>

      {/* 5. 연구 및 시스템의 한계 */}
      <div className="ax-card border-amber-200 p-4 space-y-2">
        <h3 className="text-sm font-semibold text-[#121716] flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 text-amber-600" />
          6. 연구 및 시스템의 한계
        </h3>
        <ul className="text-xs text-[#45504d] space-y-1 list-disc pl-4 leading-relaxed">
          <li><strong className="text-[#121716]">합성 시뮬레이션 기반:</strong> 실제 광고 계정의 API 연동 및 고객사 실측 데이터가 아닌 다중 시드 시뮬레이션 데이터와 CSV 업로드를 기반으로 검증했습니다.</li>
          <li><strong className="text-[#121716]">Live LLM 정량 비교 미실행:</strong> 유료 LLM API 키 미설정 상태이므로 일반 LLM(방식 A)과 Live Tool-Calling(방식 C)의 토큰·환각률 비교는 <code>NOT_EXECUTED</code>로 명시했습니다.</li>
          <li><strong className="text-[#121716]">수리 최적화 및 A/B 가정:</strong> 예산 최적화는 Adstock/교차 효과를 제외한 정적 Power-law 시뮬레이션이며, A/B 통계는 비무작위 관찰 데이터이므로 인과효과 단정이 불가합니다.</li>
          <li><strong className="text-[#121716]">URL 접속 검증 범위:</strong> 캠페인 검수는 URL 구문 및 UTM 형식만 검증하며 외부 서버 HTTP 접속(200 OK)은 수행하지 않습니다.</li>
        </ul>
      </div>

      {/* 6. 사용 기술 */}
      <div className="ax-card p-4 space-y-2.5">
        <h3 className="text-sm font-semibold text-[#121716] flex items-center gap-1.5">
          <Cpu className="w-4 h-4 text-[#007e60]" />
          7. 사용 기술 및 선택 이유
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
          {techStack.map((t) => (
            <div key={t.layer} className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2]">
              <div className="font-semibold text-[#121716]">{t.layer}</div>
              <div className="text-[11px] font-mono text-[#007e60] mt-0.5">{t.tech}</div>
              <p className="text-[#45504d] mt-1 leading-relaxed">{t.reason}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 7. GitHub 및 기술 문서 */}
      <div className="ax-card bg-[#f8faf9] p-4 text-xs text-[#45504d] flex items-start gap-2.5">
        <GitBranch className="w-4 h-4 text-[#007e60] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold text-[#121716]">8. 소스코드 · 기술 문서 · 재현 가이드</div>
          <div>
            전체 소스코드(<code>src/</code>), Python 연구 모듈(<code>research/</code>, <code>requirements.lock.txt</code>),
            단위·Parity·에이전트 테스트(<code>tests/</code>), n8n 워크플로우(<code>automations/n8n/</code>),
            13개 섹션 연구 보고서(<code>docs/RESEARCH_REPORT.md</code>) 및 무료 배포 가이드(<code>README.md</code>, <code>vercel.json</code>)가 프로젝트 저장소에 포함되어 있습니다.
          </div>
        </div>
      </div>
    </div>
  );
}
