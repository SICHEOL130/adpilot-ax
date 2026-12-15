# AdPilot AX

**연구 주제:** 머신러닝과 LLM 에이전트를 활용한 디지털 광고 성과 분석 및 운영 의사결정 자동화 시스템  
(*Machine Learning and LLM Agent-Based Decision Support System for Digital Advertising Operations*)

**프로젝트 유형:** 비즈니스 애널리틱스 전공 연계 개인 연구 프로젝트

> **프로젝트 성격 고지**  
> 본 프로젝트는 공식 학교 과제, 학위 논문, 또는 실제 기업 고객사를 대상으로 운영하는 상용 서비스가 아닙니다. 대학원에서 학습한 데이터 분석, 머신러닝, 통계적 가설검정 및 수리적 최적화 방법론을 실제 디지털 광고 운영 문제에 적용하고, 분석 결과를 AI 에이전트 및 업무 자동화 시스템과 결합하여 광고 운영 담당자의 반복 업무와 의사결정을 지원하고자 직접 설계·구현·검증한 **개인 연구 및 개발 프로젝트**입니다.

---

## 1. 연구 배경 및 목적

디지털 광고 운영 환경에서 매체 자동화 알고리즘(Google PMax, Meta Advantage+ 등)이 입찰과 타겟팅의 상당 부분을 담당하게 되면서, 광고 운영자의 핵심 역할은 **① 성과 이상과 트래킹 누락의 조기 탐지**, **② 데이터 누수 없는 시계열 성과 예측과 제약 조건 하 예산 최적화**, **③ 통계적 가설검정 기반의 소재 개선**, **④ 수치 환각 없는 AI 기반 운영 의사결정 자동화**로 이동하고 있습니다.

**AdPilot AX**는 이러한 실무 문제를 해결하기 위해 오프라인 Python 연구 파이프라인(이상 탐지 6종, 성과 예측 4종, 수리적 예산 최적화, A/B 통계 검정, 에이전트 평가)과 실시간 Next.js/TypeScript 웹 의사결정 지원 시스템을 하나로 통합한 프로젝트입니다.

---

## 2. 해결하고자 하는 비즈니스 문제

1. **멀티채널 데이터 분산 및 오경보 누적:** 4개 매체(Google Ads, Meta Ads, Naver Search, Kakao Moment)의 데이터를 수동 취합하고 단순 임계값에 의존하면 주말·월초 계절성에 의한 오경보(False Positive)와 이동평균 기준선 오염(Masking Effect)이 반복됩니다.
2. **트래킹 누락 및 세팅 오류 발견 지연:** 매체 전환 스크립트 장애(GA4 괴리), 일정 역전, 예산 모순, 중복 캠페인명, UTM 누락, 가격 불일치, 금칙어 위반을 집행 전·후에 일관되게 점검하기 어렵습니다.
3. **직관적 예산 배분과 관찰 데이터의 인과 단정 오류:** 수확체감과 매체별 제약조건을 고려하지 않은 예산 배분, 그리고 무작위 배정(RCT)이 없는 소재 성과 비교를 인과효과로 단정하는 오류가 발생합니다.
4. **일반 LLM 기반 분석의 수치 환각 및 입력 범위 오류:** 원시 데이터를 일반 LLM에 그대로 넣으면 산술 오류가 발생하며, 존재하지 않는 날짜·기간 역전·보유 기간 외 질의·세부 매체 데이터 부재 상황에서 임의의 분석 결과를 생성할 위험이 있습니다.

---

## 3. 데이터 구성 및 생성 방법

본 프로젝트는 외부 고객사의 비공개 실측 데이터가 아닌, 재현 가능한 **시뮬레이션 데이터셋**과 사용자가 직접 업로드하는 **CSV/Excel 데이터**를 명확히 구분하여 처리합니다.

- **실시간 운영 데모 데이터 (`src/lib/seed-data.ts`, `data/sample_ads_90d.csv`):**
  - 시드(`20261214`), 최근 90일(`2026-09-16` ~ `2026-12-14`), 4개 매체·9개 캠페인·1,350행, 정상 구간과 7종 주입 이상(전환 0건, GA4 괴리, 광고비 급증, CTR 급락, CPA 상승 등) 포함.
  - UI 상단에 `DEMO DATA` 배지를 상시 표시하며, 실제 광고 매체 OAuth API와는 연동되어 있지 않습니다.
- **오프라인 연구 실험 데이터 (`research/data_generator.py`):**
  - 기본 5개 시드(`20261214`~`20261218`) + 운영 모델 독립 검증 3개 시드(`20261219`~`20261221`) × 180일 × 9개 캠페인.
  - Python `hash()` 무작위화 대신 SHA-256 결정론적 위상을 적용하여 서로 다른 프로세스(`PYTHONHASHSEED=1` vs `999`)에서도 100% 동일한 데이터(SHA-256 `bfee4cc680bb04b5b4b2c079af249bdffe6df0715d76bbd084e9a9e3364bae5e`)가 생성됨을 검증했습니다.
- **사용자 CSV/Excel 업로드 (`src/lib/csv-parser.ts`):**
  - `.csv`, `.xlsx`, `.xls` 지원(최대 5MB·20,000행), 필수 컬럼 검증, 존재하지 않는 달력 날짜(`2026-02-30` 등) 행 자동 제외 및 경고 안내. 잘못된 숫자·음수·소수 노출/클릭수·노출 초과 클릭수 행도 제외하며 원인을 표시합니다. 미제공 선택 컬럼은 기존 기본값을 사용합니다.

---

## 4. 분석 방법론 및 알고리즘 선정 이유

| 연구 영역 | 비교 방법론 / 알고리즘 | 선정 및 채택 이유 |
|---|---|---|
| **이상 탐지 (6종)** | Z-Score, IQR, EWMA, Isolation Forest, Legacy Hybrid v1, **EWMA-Hybrid v2** | 단독 EWMA는 추세·단변량 민감도가 높으나 복합 클릭/CVR 이상에 약하고, 규칙 모델은 계절성 오경보가 높음. 두 강점을 결합한 **EWMA-Hybrid v2**가 5-Seed 및 독립 3-Seed Holdout 모두에서 최고 F1·최저 수준 FPR을 달성해 실시간 운영 엔진 기본 모델로 채택 |
| **성과 예측 (4종)** | 7일 Moving Average, Ridge Linear Regression, Random Forest, XGBoost | 예측 시점($t-1$) 확보 변수만 사용하는 5-Fold Expanding-Window Rolling Backtest로 광고비·전환(XGBoost), 매출(Linear Regression), ROAS(Random Forest) 등 지표별 비선형성과 분산을 객관 비교 |
| **예산 배분 최적화** | Equal, Baseline, Proportional vs **SciPy SLSQP** | 매체별 Power-law 수확체감 함수($R_i(b_i)=\alpha_i b_i^{\beta_i}$)와 총예산·매체 상하한·최소 ROAS 제약을 비중 스케일링($O(1)$)과 해석적 Gradient, 7-Start 다중 초기값 SLSQP로 풀어 제약 오차 `0.0`의 동일 수렴해 확보 |
| **A/B 통계 검정** | Two-Proportion Z-Test, 95% CI, Cohen's $h$, Power Analysis | 클릭률·전환율 비교에서 두 그룹의 관측·합동 기대 성공/실패 빈도가 각각 10 이상인 경우에만 Z 검정을 수행하고, 표본 크기와 검정력 및 관찰 데이터의 한계를 제시 |
| **AI 운영 에이전트** | 결정론적 8종 분석 도구 호출(Tool-Calling) + 승인형(Human-in-the-Loop) | 수치 계산·기간 검증·매체/캠페인 존재 검증을 결정론적 코드에 위임해 환각을 방지하고, 존재하지 않는 날짜·기간 역전·세부 매체 데이터 부재 시 임의 분석을 차단 |

---

## 5. 시스템 아키텍처

```text
[오프라인 Python 연구 모듈 (research/)]
  data_generator.py ──▶ anomaly_benchmark.py (6종)
                    ──▶ performance_forecast.py (4종, 5-Fold Rolling)
                    ──▶ budget_optimizer.py (SciPy SLSQP, 7-Start)
                    ──▶ ab_testing.py (statsmodels Z-test & Power)
                    ──▶ agent_evaluation.py (12문항 실측)
                    └──▶ src/data/research-results.json (재현 결과 내보내기)

[실시간 웹 애플리케이션 (Next.js 15 + TypeScript)]
  Data Sources (90일 시드 / CSV·Excel 업로드)
    ├──▶ Overview / Campaigns (11개 표준 지표 · 기간 검증 · 검색어 · 예산 시뮬레이터)
    ├──▶ Diagnostics (EWMA-Hybrid v2 실시간 이상 탐지 · 10종 세팅 자동 검수)
    ├──▶ AI Agent (8종 결정론적 도구 호출 · 날짜/매체/캠페인 검증 · 승인형 제안)
    ├──▶ Creative Studio (4매체 규격 카피 · A/B 변형 · 금칙어·가격 검수)
    ├──▶ Automation & Reports (4종 워크플로우 · n8n JSON · 8섹션 HTML/PDF 보고서)
    └──▶ Research Lab (6개 연구 탭 · Python 연구 결과 + 실시간 A/B 검정)
```

---

## 6. 연구 실험 설계 및 실제 성능 평가 결과

- **Python 실행 환경:** Python `3.12.7`, `numpy 2.5.4`, `pandas 2.3.3`, `scipy 1.18.1`, `scikit-learn 1.8.0`, `xgboost 3.2.0`, `statsmodels 0.14.6` ([`research/requirements.lock.txt`](./research/requirements.lock.txt))
- **데이터 누수 방지:** 이상 탐지는 `Train (Day 1–90)` / `Validation (Day 91–135, 튜닝 전용)` / `Holdout Test (Day 136–180)` 시간순 3분할 + 미사용 독립 Holdout 3시드(`20261219`~`20261221`, 1,215 캠페인-일자) 검증. 성과 예측은 5-Fold Rolling Backtest(당일 실적 피처 완전 배제).

### 핵심 실측 결과 요약

1. **이상 탐지 (5-Seed Holdout 2,025 캠페인-일자):**
   - **EWMA-Hybrid v2:** Precision `74.89%`, Recall `92.73%`, **F1 `82.55%`**, FPR `2.39%` (`81.26ms`)
   - EWMA `73.93%` / IQR `71.20%` / Legacy Hybrid v1 `68.28%` / Isolation Forest `67.26%` / Z-Score `47.27%`
2. **Python 연구 엔진 vs TypeScript 운영 엔진 독립 Holdout 3시드(1,215 캠페인-일자) 비교:**
   - **코어 알고리즘 일치율 (Parity):** `1,215 / 1,215 (100.0%)`
   - **Python 연구 `EWMA-Hybrid v2` (3-시드 평균 Macro):** Precision `71.74%`, Recall `87.38%`, **F1 `78.37%`**, FPR `2.65%` (v1 대비 `+7.92%p`, 오탐 31.8% 감소)
   - **TypeScript 실시간 운영 엔진 (`detectAnomalies`, 확장 경보 포함):**
     - 전체 합산 (Micro Pooled): Precision `66.36%`, Recall `87.65%`, **F1 `75.53%`**, FPR `3.17%`
     - 3-시드 평균 (Macro Mean): Precision `67.70%`, Recall `87.38%`, **F1 `75.82%`**, FPR `3.18%`
3. **시계열 성과 예측 (5-Fold Rolling Backtest):**
   - `spend` XGBoost `R²=0.9572` / `conversions` XGBoost `R²=0.7722` / `revenue` Ridge Linear Regression `R²=0.7782` / `roas` Random Forest `R²=0.6247`
4. **SciPy SLSQP 예산 배분 최적화 (시뮬레이션 모형 내 결과):**
   - `CONVERGED_MULTISTART` (7/7 다중 초기값 동일 수렴, 해 편차 `0.0원`, 제약 오차 `0.0`)
   - 모형 내 기대 매출: `Equal (1.60억, 제약 위반)` < `Baseline (1.63억)` < `Proportional (1.69억)` < **`SLSQP (1.75억, 기존 대비 +7.17% / 비례 대비 +3.73%)`** *(※ 시뮬레이션 결과이며 실제 광고 집행 성과 보장 아님)*
5. **결정론적 분석 엔진 평가 (Python 12문항 실측):**
   - 방식 B(결정론적 엔진): 수치 정확도 **`91.7%` (11/12)**, 근거 일치율 **`100.0%`**, 도구 선택 **`100.0%`**, 평균 실행시간 **`60.73ms`**
   - 방식 A(일반 LLM)·방식 C(Live LLM Tool-Calling): 외부 유료 API 키 미설정 환경으로 **`NOT_EXECUTED`** 상태 유지 (임의 수치 생성 없음)
6. **자동화 테스트 (`npm test`):**
   - **5개 파일, 47개 테스트 전체 통과** (`Vitest 5.1.2`, 상세 최신 검증 기록: [`docs/DEPLOY_VERIFICATION.md`](./docs/DEPLOY_VERIFICATION.md))
   - 포함 범위: 존재하지 않는 날짜·기간 역전·전체 달력 날짜 누락 시 기간 비교 `N/A` 및 사유 표시, BOM 없는 UTF-8 한글 CSV 디코딩, CSV·Excel `sub_channel` 및 GA4 전환/매출 개별 출처(`measured`/`fallback`) 왕복 보존, GA4 대체값 정합성 판정 차단, 샘플·업로드 데이터 완전 분리, 11개 지표 계산 정확성, Python-TS Parity(`1,215/1,215 = 100%`) 및 `src/data/ts-production-validation.json` 일치 검증

---

## 7. 광고 운영 자동화 과정

1. **데이터 수집·정제:** 90일 시드 데이터 또는 CSV/Excel 업로드 → 날짜·컬럼 유효성 검증 → 11개 표준 지표 및 GA4 괴리율 자동 산출
2. **모니터링·진단:** `EWMA-Hybrid v2` 실시간 이상 탐지 + 10종 캠페인 세팅 오류(일정·예산·중복명·UTM·URL 구문·전환 이벤트·가격 불일치·금칙어) 자동 검수
3. **의사결정 지원·실행 제어:** AI Agent의 결정론적 도구 호출 기반 원인 진단 및 승인형(Human-in-the-Loop) 조치안 제안, 4매체 소재 생성·컴플라이언스 검수, 수확체감 예산 시뮬레이션
4. **파이프라인·리포팅:** 4종 자동화 워크플로우 즉시 실행(실측 실행시간·처리 건수 기록), n8n Import용 JSON 4종(`automations/n8n/`), 8섹션 일간·주간·월간·캠페인·검수 리포트 HTML/PDF 저장

---

## 8. 연구의 한계 및 향후 발전 방향

- **합성 시뮬레이션 기반:** 실제 기업 광고 계정의 API 데이터나 비정형 시장 이벤트(플랫폼 장애, 품절, 경쟁사 대규모 프로모션)를 완전히 대변하지 못합니다.
- **Live LLM 정량 비교 미실행:** 외부 LLM API 키 미설정 환경으로 일반 LLM(방식 A)과 Live Tool-Calling(방식 C)의 토큰·환각률 정량 비교는 `NOT_EXECUTED` 상태입니다.
- **정적 예산 모형 및 관찰 A/B 한계:** 예산 최적화는 Adstock(이월 효과)과 매체 간 시너지를 제외한 정적 Power-law 모형이며, A/B 통계는 비무작위 관찰 데이터이므로 인과효과 단정이 불가합니다.
- **외부 연동 범위:** 실제 광고 매체 API, 외부 URL HTTP 접속(200 OK) 검증, 실제 Slack/이메일 발송은 미연동 상태이며 시뮬레이션/구문 검증임을 화면에 명시합니다.
- **향후 발전 방향:** 베이지안 MMM(Adstock + Hill 포화 함수) 확장, 실제 매체 API·GA4 BigQuery 연동, 승인된 API 키 기반 Live LLM 3방식 비교 실험 수행.

---

## 9. 사용 기술

- **Frontend / Web App:** Next.js `15.5.29` (App Router), React `19.2.9`, TypeScript, Tailwind CSS, Recharts, SheetJS (`xlsx@0.20.3` 공식 CDN 패치), Lucide Icons
- **Runtime & Security:** Node.js `24.x` LTS (`engines`, `.nvmrc`, `.node-version`), PostCSS `^8.5.35` overrides (`npm audit` 취약점 `0건`)
- **Data Science & Research (Python):** Python 3.12, NumPy, pandas, SciPy, scikit-learn, XGBoost, statsmodels
- **Automation & Testing:** 자체 워크플로우 엔진, n8n JSON 템플릿, Vitest `5.1.2`

---

## 10. 서비스 실행 방법

### 로컬 웹 애플리케이션 실행 (Node.js 24 LTS 권장)

```bash
cd adpilot-ax
npm ci
npm run dev
# 브라우저에서 http://localhost:3000 접속 (회원가입·API 키 없이 즉시 체험 가능)
```

### 테스트, 타입 검사 및 프로덕션 빌드

```bash
# 단위·통합·정확성·Parity 테스트 (Vitest)
npm test

# TypeScript 타입 검사
npx tsc --noEmit

# 프로덕션 빌드 및 실행
npm run build
npm run start
```

### Python 연구 실험 재현

```bash
pip install -r research/requirements.lock.txt
python research/run_all_experiments.py
python research/export_holdout_for_ts.py
```

### 무료 배포 가이드 (GitHub Free + Vercel Hobby — 비용 0원)

별도의 유료 서버, 외부 데이터베이스, 커스텀 도메인, 유료 LLM API 키 없이 무료 요금제만으로 공개 데모 URL을 배포할 수 있습니다. 기본값은 `ENABLE_LIVE_LLM=false`이며, 방문자는 회원가입·API 키 입력·설치 없이 모든 핵심 기능을 즉시 체험할 수 있습니다.

1. **GitHub 무료 저장소 생성 및 업로드**
   ```bash
   cd adpilot-ax
   git init
   git add .
   git commit -m "chore: AdPilot AX Sharp Final Edition"
   git branch -M main
   git remote add origin https://github.com/<your-username>/adpilot-ax.git
   git push -u origin main
   ```
   > `.env`, `.env.local` 등 비밀정보 파일은 `.gitignore`에 의해 제외되며 저장소에 포함하지 않습니다.

2. **Vercel Hobby(무료) 프로젝트 연결**
   - [Vercel](https://vercel.com)에 GitHub 계정으로 로그인 → **Add New Project** → 방금 올린 `adpilot-ax` 저장소 선택
   - **Framework Preset:** `Next.js` (자동 인식)
   - **Node.js Version:** `package.json`의 `"engines": { "node": "24.x" }`가 자동 적용됨 (`24.x LTS`)
   - **Root Directory:** 저장소 루트가 `adpilot-ax` 내부라면 `./`, 상위 폴더가 포함되어 있다면 `adpilot-ax` 지정
   - **Build Command:** `npm run build` / **Output Directory:** `.next` (기본값 유지)

3. **환경변수 설정 (무료 데모 기본값)**
   - **Environment Variables**에 아래 1개만 설정(또는 생략 시 코드 기본값 `false` 적용):
     - `ENABLE_LIVE_LLM` = `false`
   - 유료 외부 LLM API 키(`OPENAI_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`)를 입력하지 않아도 결정론적 8종 분석 도구 기반 AI Agent, 대시보드, CSV/Excel 업로드, 이상 탐지, 캠페인 검수, 소재 생성, 워크플로우, 리포트, Research Lab 전체가 비용 0원으로 정상 작동합니다.

4. **Deploy 클릭 및 동작 확인**
   - `vercel.json`의 서울 리전(`icn1`) 및 API `no-store` 헤더가 자동 적용됩니다.
   - 배포 완료 후 발급된 `https://<project>.vercel.app` 주소에서 Overview, Data Sources CSV/Excel 업로드, AI Agent, Research Lab을 확인합니다.

---

## 11. 포함 문서 및 주요 파일

- 연구 보고서 (13개 섹션): [`docs/RESEARCH_REPORT.md`](./docs/RESEARCH_REPORT.md)
- 최종 배포 전 검증 기록 (보안·GA4·기간비교·10페이지): [`docs/DEPLOY_VERIFICATION.md`](./docs/DEPLOY_VERIFICATION.md)
- 테스트 및 실측 벤치마크 문서: [`docs/TESTING_AND_BENCHMARK.md`](./docs/TESTING_AND_BENCHMARK.md)
- 품질 검수 및 회귀 검증 기록: [`docs/QUALITY_REVIEW.md`](./docs/QUALITY_REVIEW.md)
- 시스템 아키텍처 문서: [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)
- Python 재현 연구 모듈: [`research/`](./research/) → [`src/data/research-results.json`](./src/data/research-results.json)
- 샘플 광고 데이터 CSV (90일 · 1,350행): [`data/sample_ads_90d.csv`](./data/sample_ads_90d.csv)
- n8n 가져오기 가능 워크플로우 JSON 4종: [`automations/n8n/`](./automations/n8n/)


### 품질 보완 버전
- 필수 매체 값 검증, 명시적 `sub_channel` (Instagram/Facebook)만 사용 및 CSV 왕복 보존.
- 샘플과 업로드 데이터의 설정·검색어·보고서·워크플로우 이력 분리.
- 보고서의 기간 누락 시 변화율 미산출.
- 추가 검증 상태는 `docs/QUALITY_REVIEW.md` 참조. 기존 연구 결과 및 외부 API 연동·비용 관리 설정은 변경하지 않음.
