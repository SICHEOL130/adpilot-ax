# AdPilot AX

**머신러닝과 LLM 에이전트를 활용한 디지털 광고 성과 분석 및 운영 의사결정 자동화 시스템**  
*Machine Learning and LLM Agent-Based Decision Support System for Digital Advertising Operations*

[![Next.js](https://img.shields.io/badge/Next.js-15.5.29-121716?style=flat-square&logo=nextdotjs&logoColor=white)](./package.json)
[![React](https://img.shields.io/badge/React-19.2.9-121716?style=flat-square&logo=react&logoColor=61DAFB)](./package.json)
[![Node.js](https://img.shields.io/badge/Node.js-24.x%20LTS-007E60?style=flat-square&logo=nodedotjs&logoColor=white)](./.nvmrc)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-121716?style=flat-square&logo=typescript&logoColor=white)](./tsconfig.json)
[![Python](https://img.shields.io/badge/Python-3.12-007E60?style=flat-square&logo=python&logoColor=white)](./research/requirements.lock.txt)
[![Tests](https://img.shields.io/badge/Vitest-47%2F47%20Passed-007E60?style=flat-square)](./docs/DEPLOY_VERIFICATION.md)
[![Security](https://img.shields.io/badge/npm%20audit-0%20Vulnerabilities-007E60?style=flat-square)](./docs/DEPLOY_VERIFICATION.md)

> **프로젝트 성격 고지 (Project Scope Notice)**  
> 본 프로젝트는 **비즈니스 애널리틱스(Business Analytics) 전공 연계 개인 연구·개발 프로젝트**입니다. 공식 학교 과제, 학위 논문, 또는 실제 기업 고객사를 대상으로 운영하는 상용 서비스가 아닙니다. 대학원에서 학습한 시계열 분석, 이상 탐지, 통계적 가설검정 및 수리적 최적화 방법론을 디지털 광고 운영 자동화(Ads AX) 실무 문제에 적용하고, 이를 결정론적 AI 에이전트 및 웹 기반 의사결정 지원 시스템으로 구현·검증했습니다. 모든 기본 데이터는 재현 가능한 시뮬레이션(`DEMO DATA`)이며, 실제 광고 매체 OAuth API와는 연동되어 있지 않습니다.

<p align="center">
  <img src="./docs/screenshots/01_overview.png" alt="AdPilot AX 통합 광고 성과 대시보드 실제 실행 화면" width="100%" />
</p>

### 한눈에 보는 핵심 실측 성과 (Key Verified Results)

| 영역 (Domain) | 핵심 구현 및 검증 결과 (Verified Result) | 근거 문서 / 데이터 |
|---|---|---|
| **이상 탐지 벤치마크 (Anomaly Detection)** | 6종 모델 5-Seed Holdout(`2,025` 캠페인-일) 비교 → **`EWMA-Hybrid v2` F1 `82.55%`**, Recall `92.73%`, FPR `2.39%` | [`research-results.json`](./src/data/research-results.json) |
| **연구 ↔ 운영 엔진 정합성 (Parity)** | 미사용 독립 3-Seed Holdout(`1,215`건) **Python–TypeScript 코어 일치율 `100.0%`**, TS 운영 엔진 Micro F1 `75.53%` | [`ts-production-validation.json`](./src/data/ts-production-validation.json) |
| **시계열 성과 예측 (Forecasting)** | 5-Fold Expanding-Window Rolling Backtest(`t-1` 피처 한정) → Spend XGBoost **`R² 0.9572`**, Revenue Ridge **`R² 0.7782`** | [`performance_forecast.py`](./research/performance_forecast.py) |
| **예산 배분 최적화 (Budget Optimization)** | `SciPy SLSQP` (비중 스케일링 + 해석적 Gradient + 7-Start 동일 수렴, 제약 오차 `0.0`) → 모형 내 기대 매출 **기존 대비 `+7.17%`** *(시뮬레이션)* | [`budget_optimizer.py`](./research/budget_optimizer.py) |
| **AI 에이전트 실측 (Agent Evaluation)** | 8종 결정론적 도구 호출(Tool-Calling) 12문항 실측 → **수치 정확도 `91.7%`**, **근거 일치율 `100.0%`**, 평균 `60.73ms` | [`agent_evaluation.py`](./research/agent_evaluation.py) |
| **품질 및 보안 검증 (QA & Security)** | `Vitest 47/47` 통과, `tsc --noEmit` 오류 `0건`, `Next.js 15.5.29` 프로덕션 빌드 성공, **`npm audit` 취약점 `0건`** | [`DEPLOY_VERIFICATION.md`](./docs/DEPLOY_VERIFICATION.md) |

---

### 목차 (Table of Contents)
1. [개발 배경 및 프로젝트 목적](#1-개발-배경-및-프로젝트-목적-background--objectives)
2. [시스템 아키텍처 및 데이터 처리 과정](#2-시스템-아키텍처-및-데이터-처리-과정-system-architecture--data-pipeline)
3. [전체 10개 페이지 실제 실행 화면 및 작동 방식](#3-전체-10개-페이지-실제-실행-화면-및-작동-방식-live-application-walkthrough)
4. [머신러닝 및 통계 분석 방법론](#4-머신러닝-및-통계-분석-방법론-ml--statistical-methodology)
5. [실제 연구 실험 결과 (표 & 그래프)](#5-실제-연구-실험-결과-empirical-research-results)
6. [사용 기술 스택 및 프로그램 실행 방법](#6-사용-기술-스택-및-프로그램-실행-방법-tech-stack--local-setup)
7. [연구 및 시스템의 한계](#7-연구-및-시스템의-한계-limitations--future-work)
8. [저장소 구조 및 포함 문서](#8-저장소-구조-및-포함-문서-repository-structure--documentation)

---

## 1. 개발 배경 및 프로젝트 목적 (Background & Objectives)

### 해결하고자 한 디지털 광고 운영 실무의 4대 문제
디지털 광고 매체(Google Ads, Meta Ads, Naver Search, Kakao Moment)가 자동 입찰(PMax, Advantage+ 등)을 고도화할수록, 퍼포먼스 마케터와 광고 운영 조직의 병목은 **반복적인 데이터 취합·검수·이상 징후 식별·의사결정 근거 정리**로 이동하고 있습니다.

1. **멀티채널 분산과 오경보 누적 (Alert Fatigue & Masking Effect):** 4개 매체 데이터를 수동 취합하고 단순 임계값(Static Threshold)이나 단순 Z-Score에 의존하면 주말·월초 계절성에 따른 오탐(False Positive)이 급증하고, 과거 이상치가 이동평균 기준선을 오염시켜 후속 이상을 놓치는 마스킹 효과가 발생합니다.
2. **집행 전·후 세팅 오류 및 트래킹 누락 지연:** 일정 역전, 일/총 예산 모순, 중복 캠페인명, UTM 파라미터 누락, 가격 불일치, 금칙어 위반, 매체–GA4 전환 스크립트 괴리를 사람이 매번 수작업으로 검수하기 어렵습니다.
3. **직관적 예산 배분과 관찰 데이터의 인과 단정 오류:** 매체별 수확체감(Diminishing Returns)과 제약조건을 무시한 예산 배분, 그리고 무작위 배정(RCT)이 없는 소재 성과 차이를 인과효과로 단정하는 통계적 오류가 빈번합니다.
4. **일반 LLM 기반 광고 분석의 수치 환각(Hallucination):** 원시 테이블을 LLM에 그대로 전달하면 산술 오류, 존재하지 않는 날짜·기간 역전·보유 기간 외 질의·세부 매체 데이터 부재 상황에서 임의의 수치를 생성하는 위험이 존재합니다.

### 프로젝트 목적
**AdPilot AX**는 위 4대 문제를 해결하기 위해 **① 오프라인 Python 정량 연구 파이프라인(이상 탐지 6종, 시계열 성과 예측 4종, 수리적 예산 최적화, A/B 통계 가설검정, 에이전트 평가)**에서 객관적으로 검증된 알고리즘을 **② 실시간 Next.js / TypeScript 운영 웹 애플리케이션(대시보드, 10종 세팅 검수, 결정론적 AI 에이전트, 소재 스튜디오, 자동화 워크플로우, 8섹션 자동 리포트)**에 직접 이식하여, 반복적인 광고 운영 업무를 자동화하고 데이터 근거 기반의 의사결정을 지원하는 것을 목표로 합니다.

---

## 2. 시스템 아키텍처 및 데이터 처리 과정 (System Architecture & Data Pipeline)

```mermaid
flowchart TD
    subgraph OFFLINE["오프라인 Python 연구 파이프라인 (research/)"]
        DG["data_generator.py<br/>5-Seed + 독립 3-Seed × 180일<br/>SHA-256 결정론적 시뮬레이션"]
        AB["anomaly_benchmark.py<br/>이상 탐지 6종 비교<br/>Train / Val / Holdout 3분할"]
        PF["performance_forecast.py<br/>성과 예측 4종 비교<br/>5-Fold Rolling Backtest"]
        BO["budget_optimizer.py<br/>SciPy SLSQP 수리 최적화<br/>Analytic Grad + 7-Start"]
        AT["ab_testing.py & agent_evaluation.py<br/>Two-Proportion Z-Test · 12문항 실측"]
        RJ["src/data/research-results.json<br/>연구 결과 동적 연동"]
        DG --> AB & PF & BO & AT
        AB & PF & BO & AT --> RJ
    end

    subgraph WEB["실시간 웹 애플리케이션 (Next.js 15.5.29 · TypeScript · Node.js 24 LTS)"]
        DS["Data Sources<br/>90일 시드(1,350행) / CSV·Excel 업로드<br/>SheetJS 0.20.3 · 최대 5MB·20,000행"]
        VAL["데이터 정합성 검증 계층<br/>달력 날짜 검증 · GA4 전환/매출 출처 분리<br/>전체 기간 커버리지(N/A) 판정"]
        OV["Overview & Campaigns<br/>11개 KPI · 전환 퍼널 · 검색어 · 예산 시뮬레이터"]
        DX["Diagnostics<br/>EWMA-Hybrid v2 실시간 탐지<br/>10종 캠페인 세팅 자동 검수"]
        AG["AI Agent (/api/agent)<br/>8종 결정론적 도구 호출<br/>승인형(Human-in-the-Loop) 제어"]
        CS["Creative Studio & Automation & Reports<br/>4매체 소재·컴플라이언스 · 4종 파이프라인 · 8섹션 HTML/PDF"]
        RL["Research Lab & About Project<br/>사전 연구 JSON + 실시간 업로드 데이터 A/B 검정"]
        DS --> VAL
        VAL --> OV & DX & AG & CS & RL
    end

    RJ --> RL
    DX -. "독립 3-Seed Holdout Parity 100% 검증<br/>ts-production-validation.json" .-> RL
```

### 데이터 처리 및 정합성 보장 원칙 (Data Integrity Rules)
1. **데이터 출처 투명성 및 완전 분리:** 기본 제공 데이터(`DEMO DATA`, 시드 `#20261214`, 최근 90일 `2026-09-16 ~ 2026-12-14`, 4매체·9캠페인·1,350행)와 사용자 업로드 데이터(`CSV / XLSX / XLS`)는 메모리 상에서 완전히 분리되며, 업로드 시 대시보드·캠페인·검색어·이상 탐지·AI 에이전트·리포트·Research Lab A/B 분석이 일괄 갱신됩니다.
2. **GA4 전환수·매출 개별 출처 분리 및 왕복 보존:** `ga4_conversions`와 `ga4_revenue`의 측정 여부(`measured` vs `fallback`)를 각각 독립적으로 추적합니다. 일부 지표만 제공된 경우 전체를 실측으로 표기하지 않으며, 대체값(`fallback`) 행은 `ga4DiscrepancyPct = null`로 처리해 `GA4_DISCREPANCY` 오탐을 원천 차단합니다. CSV/Excel 다운로드 후 재업로드 시에도 `ga4_conversions_source`, `ga4_revenue_source` 및 빈 대체값 셀 규약으로 출처가 100% 보존됩니다.
3. **전체 달력 날짜 범위 기간 비교 검증:** 현재 기간과 이전 비교 기간 모두 요청된 전체 달력 날짜를 빠짐없이 충족할 때만 전기 대비 증감률을 산출합니다. 관측 일수가 우연히 같더라도 누락 날짜가 존재하면 부정확한 변화율을 숨기고 `N/A`와 구체적인 누락 날짜 사유를 표시합니다.
4. **비용·개인정보 안전 구조:** 공개 데모 기본값은 `ENABLE_LIVE_LLM=false`이며, 업로드 파일은 DB에 영구 저장되지 않고 브라우저 메모리 및 요청 처리 직후 폐기되는 자체 서버 API(`/api/agent`, `/api/creative`)에서만 처리됩니다.

---

## 3. 전체 10개 페이지 실제 실행 화면 및 작동 방식 (Live Application Walkthrough)

> 아래 10장의 이미지는 모두 목업(Mockup)이나 가상 시안이 아닌, **실제 프로덕션 빌드(`Next.js 15.5.29`, `Node.js 24 LTS`)를 브라우저(`1440×900`)에서 실행하고 기능을 직접 동작시켜 촬영한 실제 화면**입니다.

### 3-1. Overview — 통합 광고 성과 대시보드
![01 Overview 실제 실행 화면](./docs/screenshots/01_overview.png)

- **주요 기능 (Key Features):** 4개 매체(Google Ads, Meta Ads, Naver Search, Kakao Moment) 통합 11개 핵심 지표(`Spend`, `Revenue`, `Impressions`, `Clicks`, `Conversions`, `CTR`, `CPC`, `CPM`, `CPA`, `CVR`, `ROAS`), 기간 프리셋(`7일/14일/30일/90일/전체`) 및 매체·캠페인 연동 필터, 일별 성과 추이(`광고비·매출` / `ROAS·CPA` 전환), 매체별 고정 색상 도넛 차트, 광고 전환 퍼널(Funnel) 및 GA4 정합성 모니터링.
- **작동 방식 (How It Works):** 필터 변경 시 `calculateMetrics()`가 `0`으로 나누기·결측치를 안전하게 방어하여 모든 지표를 실시간 재계산하며, `evaluatePeriodComparisonCoverage()`가 현재·이전 비교 기간의 전체 달력 날짜 누락 여부를 검증한 뒤 완전한 기간에 한해 전기 대비 증감률과 스파크라인을 표시합니다.

---

### 3-2. Campaigns — 캠페인 성과 분석 · 검색어 최적화 · 예산 시뮬레이터
![02 Campaigns 실제 실행 화면](./docs/screenshots/02_campaigns.png)

- **주요 기능 (Key Features):** 9개 캠페인 정렬·검색 성과 테이블(매체별 고유 색상·목표 ROAS 대비 달성 상태·GA4 실측 전환 병기·캠페인별 상세 리포트 즉시 생성), 검색어(Search Term) 분석 및 신규 확장·제외 키워드 추천 탭, 수확체감(Power-law) 기반 매체별 예산 최적화 시뮬레이터 탭.
- **작동 방식 (How It Works):** 캠페인별 광고비·매출·소진율을 집계하여 정렬하고, 검색어 분석기(`keyword-optimizer.ts`)는 클릭·전환·CPA 기준에 따라 확장 키워드와 비용 낭비 제외 키워드를 분류합니다. 예산 시뮬레이터(`budget-simulator.ts`)는 총예산 및 매체별 가중치 조정에 따른 예상 매출·전환·ROAS·CPA 변화를 시뮬레이션 결과 고지와 함께 비교 제공합니다.

---

### 3-3. Diagnostics — 실시간 이상 탐지(`EWMA-Hybrid v2`) 및 10종 세팅 자동 검수
![03 Diagnostics 실제 실행 화면](./docs/screenshots/03_diagnostics.png)

- **주요 기능 (Key Features):** Research Lab 독립 Holdout 검증으로 선정된 **`EWMA-Hybrid v2`** 실시간 이상 탐지(`Legacy Hybrid v1`과 화면 내 즉시 비교 전환 가능), 5개 민감도 임계값 슬라이더 실시간 조정(`Z-Score`, `광고비 급증`, `CTR 급락`, `CPA 상승`, `GA4 불일치`), 심각도(`Critical/High/Medium`) 필터·처리 상태(`Open/In Review/Resolved`) 관리, **캠페인 세팅 자동 검수 탭**(10종 오류·경고 자동 진단).
- **작동 방식 (How It Works):** `anomaly-detector.ts`가 과거 데이터만을 참조하는 강건 EWMA(`shift(1)`)와 광고 도메인 규칙(전환 0건, 예산 초과 소진, 실측 GA4 전환 괴리율 등)을 결합해 발생일·이전/현재 수치·변화율·탐지 근거·추천 조치를 산출합니다. `campaign-auditor.ts`는 일정 역전, 예산 모순, 중복 캠페인명, UTM 누락, URL 형식, 전환 이벤트, 상품/광고 문구 가격 불일치, 금칙어 위반을 규칙 기반으로 전수 검수합니다.

---

### 3-4. AI Agent — 결정론적 도구 호출(Tool-Calling) 광고 운영 에이전트
![04 AI Agent 실제 실행 화면](./docs/screenshots/04_ai_agent.png)

- **주요 기능 (Key Features):** 자연어 광고 성과 질의응답(7종 원클릭 추천 질문 + 자유 날짜·예산·매체 질의), 실제 실행된 분석 도구 목록과 소요 시간(`ms`) 및 입출력 근거 펼치기, **3단 구조화 답변 카드(`1. 계산 결과 · 확인 사실` / `2. 분석 근거 · 추론` / `3. 개선안 · 추가 검증 가설`)**, 담당자 승인형(`Human-in-the-Loop`) 액션 제어.
- **작동 방식 (How It Works):** 질의가 `/api/agent`로 전달되면 먼저 날짜 유효성(존재하지 않는 날짜·시작/종료일 역전·데이터 보유 기간 외 여부)과 캠페인·세부 매체(Instagram/Facebook 등) 존재 여부를 검증합니다. 이후 8종 결정론적 분석 도구(`compare_periods`, `get_campaign_performance`, `get_detected_anomalies`, `calculate_kpi_breakdown`, `run_campaign_audit`, `simulate_budget_reallocation` 등)로 정확한 수치를 산출해 환각을 방지하며, 예산·입찰 변경은 자동 집행하지 않고 담당자 검토·승인 단계를 거치도록 설계했습니다.

---

### 3-5. Creative Studio — 매체 규격별 광고 소재 생성 및 컴플라이언스 자동 검수
![05 Creative Studio 실제 실행 화면](./docs/screenshots/05_creative_studio.png)

- **주요 기능 (Key Features):** 상품명·핵심 설명·정가/혜택가·타겟 고객·광고 목적·브랜드 톤앤매너·필수 키워드·금칙어 브리프 입력, 4개 매체 규격 최적화 광고 문구(Google Ads, Meta Ads, Naver Search, Kakao Moment), 8항목 자동 컴플라이언스 검수(`PASS / FAIL`), A/B 테스트 변형 카피 3안, 이미지 생성 프롬프트 및 15초 영상 스토리보드 생성.
- **작동 방식 (How It Works):** `/api/creative`와 `creative-engine.ts`가 매체별 공식 권장 글자 수 규격(Google/Naver 제목 ≤15자·설명 ≤45자, Meta 제목 ≤40자·본문 ≤125자, Kakao 제목 ≤18자·설명 ≤30자)에 맞춰 카피 패키지를 생성한 뒤, 금칙어·과장 표현·가격/혜택 표기 일치·브랜드 핵심 키워드 반영·매체 길이 제한을 자동 검수해 즉시 통과 여부를 판정합니다.

---

### 3-6. Automation — 반복 운영 워크플로우 자동화 및 실측 효과 측정
![06 Automation 실제 실행 화면](./docs/screenshots/06_automation.png)

- **주요 기능 (Key Features):** 6열 자동화 효과 실측 지표(자동 검수 캠페인 수, 발견 오류/경고, 탐지 이상 건수, 자동 생성 리포트 수, 실제 파이프라인 실행 시간 `ms`, 테스트 탐지 정확도), 4종 원클릭 실행 워크플로우(`일간 모니터링 → 이상 탐지 → 리포트`, `세팅 오류 자동 검수`, `소재 생성·규격 검수`, `성과 급락 알림 초안`), 단계별 실행 이력 타임라인, 실제 n8n 가져오기(Import) 가능한 JSON 4종 내보내기.
- **작동 방식 (How It Works):** `workflow-engine.ts`가 각 파이프라인의 4~5개 단계를 실제 코드로 순차 실행하며 단계별 처리 건수와 `performance.now()` 실측 소요 시간(`ms`)을 기록합니다. 수동 작업 소요 시간은 실측이 아닌 실무 가정치임을 명시하며, 외부 Slack/이메일 알림은 미연동 시뮬레이션 상태로 투명하게 표시합니다.

---

### 3-7. Reports — 8섹션 자동 운영 리포트 생성 및 HTML/PDF 내보내기
![07 Reports 실제 실행 화면](./docs/screenshots/07_reports.png)

- **주요 기능 (Key Features):** 일간 운영·주간 성과·월간 성과·세팅 오류 검수·캠페인 상세 보고서 5종 원클릭 생성, 보고서 인덱스 관리, 표준 **8개 섹션**(1. Executive Summary → 2. 핵심 성과 지표 → 3. 기간별 성과 비교 → 4. 매체 및 캠페인별 분석 → 5. 이상 탐지 및 오류 검수 → 6. 성과 변화 원인 가설 → 7. 우선순위별 개선안 → 8. 후속 확인 사항) 렌더링, 독립 실행형 HTML 다운로드 및 PDF 인쇄/저장.
- **작동 방식 (How It Works):** `report-generator.ts`가 현재 활성 데이터셋의 지표·이상 탐지·세팅 검수 결과를 통합해 화면 보고서와 `renderReportToHtml()` 다운로드 HTML이 100% 동일한 수치·GA4 출처(`실측`/`대체값`)·기간 비교(`N/A` 사유 포함) 기준을 유지하도록 생성합니다.

---

### 3-8. Data Sources — 90일 시드 데이터 관리 및 CSV/Excel 업로드·다운로드
![08 Data Sources 실제 실행 화면](./docs/screenshots/08_data_sources.png)

- **주요 기능 (Key Features):** 현재 활성 데이터셋 상태 배너(`DEMO DATA` vs `USER UPLOAD`), 원클릭 `CSV` 및 `Excel(.xlsx)` 다운로드, 드래그 앤 드롭 파일 업로드(`.csv`, `.xlsx`, `.xls` 지원, 최대 `5MB`·`20,000행`), 4매체 및 GA4 커넥터 상태 투명 고지(실제 OAuth 미연동 `DEMO` 명시), 최근 15행 원시 데이터 미리보기(전환·매출별 실측/대체 라벨 분리 표기) 및 `DEMO 데이터로 복원`.
- **작동 방식 (How It Works):** 보안 패치된 공식 **SheetJS `xlsx@0.20.3`**(`csv-parser.ts`)으로 UTF-8 한글 CSV 및 Excel 시리얼 날짜를 파싱하며, 필수 컬럼 누락·존재하지 않는 달력 날짜(`2026-02-30` 등)·음수/비정상 숫자·노출 초과 클릭수 행을 자동 필터링하고 사유를 안내합니다. 데이터 전송 경로(브라우저 메모리 처리 vs `/api/agent` 요청 처리 vs `ENABLE_LIVE_LLM=false` 외부 API 미전송)를 명확히 고지합니다.

---

### 3-9. Research Lab — 6개 비즈니스 애널리틱스 연구 실험실
![09 Research Lab 실제 실행 화면](./docs/screenshots/09_research_lab.png)

- **주요 기능 (Key Features):** `research-results.json`과 `ts-production-validation.json`에서 직접 불러오는 상단 4열 동적 성과 스트립, **6개 연구 탭**(`01 Anomaly Detection`, `02 Performance Prediction`, `03 Budget Optimization`, `04 Agent Evaluation`, `05 A/B Testing`, `06 Research Report`).
- **작동 방식 (How It Works):** 사전 계산된 오프라인 Python 연구 결과(`PRE-COMPUTED RESEARCH`)와 현재 로드된 데이터(사용자 업로드 포함)로 실시간 계산하는 `05 A/B Testing` (`LIVE DATASET`)을 배지로 명확히 구분합니다. 화면에 하드코딩된 연구 수치를 제거하고 JSON과 실시간 동기화되도록 구성했습니다.

---

### 3-10. About Project — 프로젝트 소개 · 동적 연구 결과 연동 및 기술 문서
![10 About Project 실제 실행 화면](./docs/screenshots/10_about_project.png)

- **주요 기능 (Key Features):** 비즈니스 애널리틱스 전공 연계 개인 연구 프로젝트 정체성 명시, 개발 배경·문제 정의, 분석 방법론 및 AI 에이전트 아키텍처 요약, JSON 동적 연동 실측 결과 카드(`Source: research-results.json · ts-production-validation.json`), 자동화 워크플로우·데이터 투명성·연구 한계 및 사용 기술 정리.
- **작동 방식 (How It Works):** `research-metrics.ts`를 통해 연구 실험 결과와 TypeScript 운영 엔진 독립 검증 결과를 동적으로 주입하므로, Python 연구 실험 또는 TS 검증 스크립트를 재실행하면 About Project와 Research Lab의 모든 지표가 자동으로 일치합니다.

---

## 4. 머신러닝 및 통계 분석 방법론 (ML & Statistical Methodology)

| 연구 영역 (Research Area) | 적용 모델 / 기법 (Models & Methods) | 핵심 설계 및 데이터 누수 방지 (Design & Leakage Prevention) |
|---|---|---|
| **1. 이상 탐지 (Anomaly Detection)** | `Z-Score`, `IQR`, `EWMA`, `Isolation Forest`, `Legacy Hybrid v1`, **`EWMA-Hybrid v2`** | 시간순 엄격 3분할(`Train Day 1–90` / `Val Day 91–135` 튜닝 전용 / `Holdout Test Day 136–180`) + 미사용 독립 3-Seed(`20261219`~`20261221`, 1,215건) 검증. 모든 이동 통계는 `shift(1)` 과거 관측치만 사용. |
| **2. 시계열 성과 예측 (Time-Series Forecasting)** | `7d Moving Average`, `Ridge Linear Regression`, `Random Forest`, `XGBoost` | 예측 대상 4종(`Spend`, `Conversions`, `Revenue`, `ROAS`). 당일 실적 변수 완전 배제(`t-1` 시점 확보 피처·지연값·요일·이동통계만 사용), **5-Fold Expanding-Window Rolling Backtest** 적용. |
| **3. 수리적 예산 최적화 (Budget Optimization)** | `Equal Split`, `Baseline`, `Proportional` vs **`SciPy SLSQP`** | 매체별 수확체감 Power-law 반응함수 $R_i(b_i)=\alpha_i b_i^{\beta_i}$ ($0<\beta_i<1$) 추정 후, 총예산 등식·매체 상하한·최소 ROAS 제약 하에서 비중 스케일링($O(1)$) + 해석적 Gradient + **7-Start 다중 초기값**으로 풀이. |
| **4. A/B 통계 가설검정 (Statistical Testing)** | `Two-Proportion Z-Test`, `95% CI`, `Cohen's h`, `Power Analysis` | 두 그룹의 관측·합동 기대 성공/실패 빈도가 각각 `10` 이상인 정규근사 조건을 충족할 때만 검정을 수행하며, 비무작위 관찰 데이터에 대한 인과 단정 금지 고지. |
| **5. AI 에이전트 평가 (Agent Evaluation)** | `방식 A (일반 LLM)` vs `방식 B (결정론적 엔진)` vs `방식 C (Live Tool-Calling)` | Ground Truth와 실제 호출 결과의 수치·단위·기간·캠페인 일치 여부를 자동 채점. 외부 유료 API 키 미설정 시 `방식 A·C` 결과를 임의 생성하지 않고 `NOT_EXECUTED`로 정직 표기. |

---

## 5. 실제 연구 실험 결과 (Empirical Research Results)

> 아래 모든 표와 그래프는 **실제 실행된 Python 연구 모듈(`Python 3.12.7`, `research/requirements.lock.txt`)과 TypeScript 운영 검증(`src/lib/ts-validation-runner.ts`)의 산출 JSON**에서 직접 생성되었습니다.

### 5-1. 이상 탐지 6종 모델 벤치마크 및 Python ↔ TypeScript 운영 엔진 Parity

<p align="center">
  <img src="./docs/charts/01_anomaly_benchmark.png" alt="이상 탐지 6종 모델 성능 및 오탐률 실측 그래프" width="100%" />
</p>

#### ① 5-Seed Holdout Test 비교 (`2,025` 캠페인-일, 평균 ± 표준편차)
| 모델 (Model) | Precision (%) | Recall (%) | **F1 Score (%)** | FPR (%) | 평균 실행시간 | Confusion Matrix (TP / FP / TN / FN) |
|---|---:|---:|---:|---:|---:|---|
| Z-Score | 39.66 ± 7.82 | 61.31 ± 10.10 | 47.27 ± 5.93 | 7.14 | 4.57 ms | TP 84 / FP 135 / TN 1,752 / FN 54 |
| Isolation Forest | 72.93 ± 11.84 | 63.63 ± 5.87 | 67.26 ± 5.00 | **1.91** | 743.71 ms | TP 88 / FP 36 / TN 1,851 / FN 50 |
| Legacy Hybrid v1 (Z-Score) | 61.77 ± 9.46 | 77.40 ± 5.33 | 68.28 ± 6.30 | 3.77 | 7.90 ms | TP 107 / FP 71 / TN 1,816 / FN 31 |
| IQR | 69.33 ± 7.32 | 74.20 ± 7.07 | 71.20 ± 4.13 | 2.49 | 6.69 ms | TP 103 / FP 47 / TN 1,840 / FN 35 |
| EWMA | 68.35 ± 9.08 | 81.72 ± 5.60 | 73.93 ± 4.81 | 2.98 | 69.02 ms | TP 113 / FP 56 / TN 1,831 / FN 25 |
| **EWMA-Hybrid v2 (운영 채택)** | **74.89 ± 8.73** | **92.73 ± 4.32** | **82.55 ± 5.54** | 2.39 | 81.26 ms | **TP 128 / FP 45 / TN 1,842 / FN 10** |

#### ② 독립 Holdout 3-Seed (`20261219`~`20261221`, `1,215` 캠페인-일) — Python 연구 vs TypeScript 운영 엔진 구분 검증
| 엔진 및 집계 방식 (Engine & Aggregation) | 코어 Parity | Precision | Recall | **F1 Score** | FPR | 비고 |
|---|---:|---:|---:|---:|---:|---|
| **Python 연구 `EWMA-Hybrid v2`** (3-시드 평균 Macro) | 기준 | 71.74% | 87.38% | **78.37%** | 2.65% | Legacy v1 대비 F1 `+7.92%p`, 오탐 `31.8%` 감소 |
| **TypeScript 운영 엔진 `detectAnomalies`** (전체 합산 Micro) | **`100.0%` (`1,215/1,215`)** | 66.36% | 87.65% | **75.53%** | 3.17% | 운영 확장 경보(예산 초과·ROAS 목표 미달 등) 포함 |
| **TypeScript 운영 엔진 `detectAnomalies`** (3-시드 평균 Macro) | **`100.0%` (`1,215/1,215`)** | 67.70% | 87.38% | **75.82%** | 3.18% | 연구 모델 수치와 운영 엔진 수치를 화면에 구분 표기 |

---

### 5-2. 시계열 광고 성과 예측 4종 모델 비교 (5-Fold Rolling Backtest)

<p align="center">
  <img src="./docs/charts/02_forecast_r2_comparison.png" alt="시계열 광고 성과 예측 4종 모델 R2 비교 그래프" width="100%" />
</p>

| 예측 대상 (Target) | Moving Average (7d) R² | Linear Regression (Ridge) R² | Random Forest R² | XGBoost R² | 최고 모델 (Best Model · RMSE) |
|---|---:|---:|---:|---:|---|
| **광고비 (Spend)** | 0.9152 | 0.9547 | 0.9488 | **0.9572** | **XGBoost** (`RMSE ₩44,737`) |
| **전환 수 (Conversions)** | 0.7303 | 0.7702 | 0.7595 | **0.7722** | **XGBoost** (`RMSE 9.02건`) |
| **매출 (Revenue)** | 0.7402 | **0.7782** | 0.7696 | 0.7702 | **Linear Regression** (`RMSE ₩742,354`) |
| **ROAS** | 0.5881 | 0.6227 | **0.6247** | 0.5910 | **Random Forest** (`RMSE 119.97%p`) |

---

### 5-3. 광고 예산 배분 수리적 최적화 (SciPy SLSQP)

<p align="center">
  <img src="./docs/charts/03_budget_optimization.png" alt="예산 배분 전략별 기대 매출 및 매체 비중 재배분 그래프" width="100%" />
</p>

| 배분 전략 (Strategy, 동일 총예산 ₩3,621만) | 제약 충족 여부 | 모형 내 기대 매출 | 모형 내 기대 ROAS | 기존 배분(Baseline) 대비 |
|---|---|---:|---:|---:|
| 균등 배분 (Equal Split) | 미충족 (`Kakao 상한 초과`) | ₩159,959,390 | 441.77% | `-2.01%` |
| 기존 배분 유지 (Baseline) | 충족 (`오차 0.0`) | ₩163,232,253 | 450.81% | 기준 (`0.00%`) |
| 기존 매출 비례 배분 (Proportional) | 충족 (`오차 0.0`) | ₩168,644,598 | 465.76% | `+3.32%` |
| **SciPy SLSQP 수리 최적화 (7-Start 수렴)** | **충족 (`오차 0.0`, 해 편차 `₩0`)** | **₩174,943,335** | **483.16%** | **`+7.17%`** *(비례 대비 `+3.73%`)* |

> ※ 본 수치는 과거 시뮬레이션 데이터로 추정한 정적 Power-law 수확체감 모형 내부의 기대값이며, 실제 광고 집행 시 동일한 매출 개선을 보장하지 않습니다.

---

### 5-4. AI 에이전트 성능 평가 (12개 평가 문항 실측)

| 평가 방식 (Approach) | 실행 상태 | 수치 정확도 | 근거 일치율 | 도구 선택 정확도 | 평균 응답 시간 | 비고 |
|---|---|---:|---:|---:|---:|---|
| **방식 A:** 분석 도구 없는 일반 LLM | `NOT_EXECUTED` | — | — | — | — | 외부 유료 API 키 미설정 (임의 수치 생성 금지) |
| **방식 B:** 결정론적 8종 분석 엔진 | **실측 완료 (`12문항`)** | **91.7% (`11/12`)** | **100.0%** | **100.0%** | **60.73 ms** | 실제 도구 호출 결과 vs 독립 Ground Truth 대조 |
| **방식 C:** 결정론적 도구 + Live LLM | `NOT_EXECUTED` | — | — | — | — | 외부 유료 API 키 미설정 (`ENABLE_LIVE_LLM=false`) |

---

## 6. 사용 기술 스택 및 프로그램 실행 방법 (Tech Stack & Local Setup)

### 사용 기술 스택 (Tech Stack)
- **Web Frontend & API:** Next.js `15.5.29` (App Router), React `19.2.9`, TypeScript `5.7.2`, Tailwind CSS `3.4.17`, Recharts `2.15`, Lucide Icons, SheetJS `xlsx@0.20.3` (공식 CDN 보안 패치)
- **Runtime & Security:** Node.js `24.x` LTS (`engines`, `.nvmrc`, `.node-version`), PostCSS `^8.5.35` (`overrides` 적용, **`npm audit` 0 vulnerabilities**)
- **Data Science & Research:** Python `3.12.7`, NumPy `2.5.4`, pandas `2.3.3`, SciPy `1.18.1`, scikit-learn `1.8.0`, XGBoost `3.2.0`, statsmodels `0.14.6`
- **Automation & Verification:** 자체 TypeScript 워크플로우 엔진, n8n Import JSON 4종, Vitest `5.1.2`

### 로컬 웹 애플리케이션 실행 (Node.js 24 LTS 권장, 회원가입·API 키 불필요)

```bash
git clone https://github.com/SICHEOL130/adpilot-ax.git
cd adpilot-ax
npm ci
npm run dev
# 브라우저에서 http://localhost:3000 접속 (ENABLE_LIVE_LLM=false 기본 데모 모드로 즉시 체험)
```

### 테스트 · 타입 검사 · 보안 감사 · 프로덕션 빌드 재현

```bash
npm audit                # found 0 vulnerabilities 확인
npm test                 # Vitest 5개 파일 · 47개 테스트 전체 실행
npx tsc --noEmit         # TypeScript 엄격 타입 검사
npm run build            # Next.js 15.5.29 프로덕션 빌드
npm run start            # 프로덕션 서버 실행
```

| 최종 검증 항목 (`Node.js v24.16.0`) | 실행 결과 | 상세 내용 |
|---|---|---|
| `npm ci` | **PASS** | `added 170 packages in 52s`, `found 0 vulnerabilities` |
| `npm audit` | **PASS** | Critical `0` · High `0` · Moderate `0` · Low `0` |
| `npm test` (`Vitest 5.1.2`) | **PASS (`47/47`)** | 지표 계산, GA4 출처 왕복, 기간 누락 `N/A`, AI 에이전트, Python–TS Parity `100%` |
| `npx tsc --noEmit` | **PASS (`0 error`)** | `@types/node@24.19.5` 및 `xlsx@0.20.3` 호환 검증 |
| `npm run build` | **PASS (`12.7s`)** | `Next.js 15.5.29`, 6/6 정적 페이지, 경고·오류 `0건` |

### Python 오프라인 연구 실험 재현

```bash
pip install -r research/requirements.lock.txt
python research/run_all_experiments.py
python research/export_holdout_for_ts.py
```

---

## 7. 연구 및 시스템의 한계 (Limitations & Future Work)

1. **합성 시뮬레이션 데이터 기반:** 90일 데모 데이터 및 180일 다중 시드 연구 데이터는 실제 기업 광고 계정의 비공개 실측 데이터나 비정형 외부 이벤트(매체 장애, 품절, 경쟁사 프로모션)를 완전히 대변하지 못합니다.
2. **Live LLM 정량 비교 미실행 (`NOT_EXECUTED`):** 유료 외부 LLM API 키 미설정 원칙(`ENABLE_LIVE_LLM=false`)에 따라 일반 LLM(방식 A)과 Live Tool-Calling(방식 C)의 토큰·비용·환각률 비교는 미실행 상태로 남겨 두었으며 임의 수치를 생성하지 않았습니다.
3. **정적 예산 모형 및 비무작위 A/B 검정 한계:** 예산 최적화는 Adstock(광고 이월 효과)과 매체 간 시너지를 제외한 정적 Power-law 모형이며, A/B 테스트는 무작위 대조 실험(RCT)이 확인되지 않은 관찰 데이터이므로 인과효과로 단정할 수 없습니다.
4. **외부 연동 범위:** 실제 Google/Meta/Naver/Kakao OAuth API, 랜딩 URL 실제 HTTP 접속(200 OK) 확인, 실제 Slack/이메일 발송은 미연동 상태이며 화면과 문서에 이를 명시했습니다.
5. **향후 발전 방향:** 베이지안 마케팅 믹스 모델링(Bayesian MMM: Adstock + Hill 포화 함수) 확장, 실제 광고 매체 API·GA4 BigQuery 파이프라인 연동, 승인된 API 키 기반 Live LLM 3방식 정량 비교 수행.

---

## 8. 저장소 구조 및 포함 문서 (Repository Structure & Documentation)

```text
adpilot-ax/
├── src/
│   ├── app/                  # Next.js App Router 페이지 및 API (/api/agent, /api/creative)
│   ├── components/views/     # 전체 10개 페이지 UI (Overview ~ About Project)
│   ├── data/                 # Python 연구 JSON (research-results.json) & TS 검증 JSON
│   └── lib/                  # 지표 계산, EWMA-Hybrid v2, 10종 검수, 에이전트 도구, CSV/Excel 파서
├── research/                 # Python 연구 모듈 (이상 탐지 6종, 예측 4종, SLSQP, A/B, 에이전트 평가)
├── tests/                    # Vitest 5개 테스트 스위트 (47개 자동화 테스트)
├── automations/n8n/          # 실제 Import 가능한 n8n 워크플로우 JSON 4종
├── data/                     # 90일 샘플 광고 데이터 CSV (1,350행)
└── docs/
    ├── screenshots/          # 전체 10개 페이지 실제 실행 고해상도 스크린샷
    ├── charts/               # 실제 연구 수치 기반 고해상도 벤치마크 그래프 3종
    ├── RESEARCH_REPORT.md    # 13개 섹션 종합 연구 보고서
    ├── ARCHITECTURE.md       # 시스템 아키텍처 상세 설계 문서
    ├── DEPLOY_VERIFICATION.md# 보안 패치(npm audit 0건)·GA4·기간비교·브라우저 검증 기록
    ├── TESTING_AND_BENCHMARK.md # 테스트 및 정량 벤치마크 문서
    └── QUALITY_REVIEW.md     # 품질 검수 및 회귀 검증 이력
```

- **종합 연구 보고서 (13개 섹션):** [`docs/RESEARCH_REPORT.md`](./docs/RESEARCH_REPORT.md)
- **최종 보안·배포 전 검증 기록:** [`docs/DEPLOY_VERIFICATION.md`](./docs/DEPLOY_VERIFICATION.md)
- **시스템 아키텍처 문서:** [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)
- **테스트 및 정량 벤치마크:** [`docs/TESTING_AND_BENCHMARK.md`](./docs/TESTING_AND_BENCHMARK.md)
- **품질 검수 기록:** [`docs/QUALITY_REVIEW.md`](./docs/QUALITY_REVIEW.md)
- **n8n 워크플로우 JSON 4종:** [`automations/n8n/`](./automations/n8n/)
- **샘플 광고 데이터 CSV (90일·1,350행):** [`data/sample_ads_90d.csv`](./data/sample_ads_90d.csv)
