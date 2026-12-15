# 머신러닝과 LLM 에이전트를 활용한 디지털 광고 성과 분석 및 운영 의사결정 자동화 시스템

**Machine Learning and LLM Agent-Based Decision Support System for Digital Advertising Operations**

> **프로젝트 성격 고지:** 본 문서는 공식 학교 과제, 학위 논문, 또는 실제 기업 고객사 프로젝트가 아닙니다. 대학원에서 학습한 데이터 분석, 머신러닝, 통계적 가설검정 및 수리적 최적화 방법론을 실제 디지털 광고 운영 문제에 적용하고 AI 에이전트 및 업무 자동화 시스템과 결합하기 위해 **AdPilot AX**와 함께 직접 설계·구현·실험한 **비즈니스 애널리틱스 전공 연계 개인 연구 프로젝트**입니다.

---

## 1. 연구 배경 및 목적

대학원에서 공부한 데이터 분석, 머신러닝, 통계적 가설검정 및 수리적 최적화 방법론을 실제 비즈니스 문제에 적용하고, 분석 결과를 AI 에이전트 및 업무 자동화 시스템과 결합하여 광고 운영 담당자의 반복 업무와 의사결정을 지원하는 것이 본 프로젝트의 출발점이다. 디지털 광고 운영에서 매체 AI(Google PMax, Meta Advantage+ 등)가 타겟팅과 입찰 최적화를 상당 부분 자동화함에 따라, 광고 운영자의 핵심 역할은 **① 성과 이상과 트래킹 오류의 신속한 탐지**, **② 데이터 누수 없는 시계열 성과 예측과 제약 조건 하 예산 최적화**, **③ 통계적 가설검정 기반의 소재 개선**, **④ 환각(Hallucination) 없는 AI 의사결정 지원**으로 재편되고 있다.

본 연구의 목적은 이상 탐지 6종 모델(개선 모델 `EWMA-Hybrid v2` 포함), 시계열 성과 예측 4종 모델, SciPy SLSQP 비선형 제약 예산 최적화, 통계적 A/B 검정, 그리고 결정론적 Tool-Calling 기반 AI 에이전트를 단일 의사결정 지원 웹 시스템(**AdPilot AX**)으로 통합하고, 검증된 연구 결과를 실제 운영 시스템(`Diagnostics`)까지 연결·검증하는 데 있다.

---

## 2. 연구 질문 (Research Questions)

- **RQ1 (이상 탐지 및 운영 적용):** 추세, 주말/월초 계절성 및 약·중·강 이상이 혼재된 멀티채널 광고 시계열에서 통계적 방법(Z-Score, IQR, EWMA), 비지도 학습(Isolation Forest), 도메인 규칙 결합 모델(Legacy Hybrid v1 vs 개선 EWMA-Hybrid v2)은 어떤 성능을 보이며, 미사용 독립 Holdout 데이터에서도 개선 효과가 유지되는가?
- **RQ2 (성과 예측):** 예측 시점(t-1 이하)에 확보 가능한 과거 실적 및 사전 계획 변수만 사용하는 5-Fold Rolling Backtest에서 Moving Average, Linear Regression, Random Forest, XGBoost는 광고비·전환·매출·ROAS 예측에서 어떤 성능을 나타내는가?
- **RQ3 (예산 최적화):** 매체별 수확체감 반응함수와 총예산·매체 하한/상한·최소 ROAS 제약 하에서 수치 스케일링과 해석적 Gradient를 적용한 SciPy SLSQP 최적화는 균등·기존·매출 비례 배분 대비 모형 내 기대 매출과 제약 충족성에서 어떤 차이를 보이는가?
- **RQ4 (AI 에이전트 신뢰성):** 실제 도구를 실행하고 독립 Ground Truth(복수 수치·이상 탐지·업로드 커스텀 데이터 포함)와 파싱 대조할 때 결정론적 에이전트의 실제 정확도와 한계는 무엇인가?

---

## 3. 기존 광고 운영 업무의 문제점

1. **계절성 오경보와 기준선 오염:** 단순 Rolling Z-Score 규칙은 주말·월초 트래픽 상승에 오경보가 발생하거나, 연속 이상 발생 시 이동평균 자체가 오염되는 Masking Effect로 후속 이상을 놓친다.
2. **트래킹 누락 발견 지연:** 매체 전환 스크립트가 중단되어 매체 전환이 0건으로 떨어져도 GA4와 자동 대조하지 않으면 비효율 캠페인으로 오인해 예산을 잘못 축소할 위험이 크다.
3. **직관적 예산 배분과 비무작위 해석 오류:** 수확체감과 제약조건을 무시한 휴리스틱 배분, 그리고 무작위 배정(RCT)이 없는 관찰 데이터의 단순 CTR/CVR 비교를 인과효과로 단정하는 오류가 빈번하다.
4. **일반 LLM 챗봇의 산술 환각:** 원시 광고 표를 LLM 프롬프트에 직접 주입하면 집계·변화율·CPA 계산 오류가 발생해 실무 신뢰성을 훼손한다.

---

## 4. 데이터 구조 및 데이터 생성 방법 (재현성 확보)

본 연구는 실제 외부 고객사 데이터가 아닌, 프로세스 독립적 재현성을 갖춘 **다중 시드 확장 시뮬레이션 데이터셋**(`research/data_generator.py`)을 구축해 수행했다. (웹 앱의 사용자 CSV/Excel 업로드 기능과 UI에서 명확히 구분된다.)

- **프로세스 간 재현성 검증:** Python `hash()` 무작위화 대신 SHA-256 결정론적 위상을 적용하여, 별도 프로세스(`PYTHONHASHSEED=1` vs `PYTHONHASHSEED=999`)에서 동일 시드(`20261214`) 생성 시 SHA-256 해시(`bfee4cc680bb04b5b4b2c079af249bdffe6df0715d76bbd084e9a9e3364bae5e`)가 100% 일치함을 검증했다.
- **규모:** 기본 연구 5시드(`20261214`~`20261218`) + 운영 모델 독립 검증 3시드(`20261219`~`20261221`) × 180일 × 9개 캠페인(Google Ads, Meta Ads, Naver Search, Kakao Moment).
- **현실적 시계열 패턴:** 캠페인별 선형 추세, 주말 트래픽 상승(+11%), 월초 1~5일 프로모션 효과(+8%), 30일 주기 계절성, 포아송 전환 샘플링 및 6종 이상 × 3단계 강도(`mild`, `moderate`, `severe`).

---

## 5. 분석 방법론

- **이상 탐지 6종 (`research/anomaly_benchmark.py`):** `Z-Score`, `IQR`, `EWMA`(정상 관측만 기준선 업데이트), `Isolation Forest`(`scikit-learn 1.8.0`), `Legacy Hybrid v1 (Z-Score + 도메인 규칙)`, 그리고 강건 EWMA와 도메인 규칙(전환 0건, GA4 괴리, 복합 클릭/CVR 이상, 예산 초과)을 결합한 **`EWMA-Hybrid v2`**.
- **시계열 성과 예측 4종 (`research/performance_forecast.py`):** 7일 Moving Average Baseline, Ridge Linear Regression, Random Forest, XGBoost(`xgboost 3.2.0`). 당일($t$) 실적 변수는 완전 배제.
- **예산 최적화 (`research/budget_optimizer.py`):** 매체별 Power-law 수확체감 함수 $R_i(b_i) = \alpha_i b_i^{\beta_i}$를 적합한 뒤, 원 단위 비스케일링으로 인한 유한차분 Gradient 붕괴를 해결하기 위해 정규화 비중 변수 $w_i = b_i / B$ + 해석적 Gradient + 7-Start 다중 초기값 `SciPy 1.18.1` SLSQP 최적화를 수행하고 모든 전략의 제약조건 오차를 검증.
- **A/B 통계 분석 (`research/ab_testing.py`, `src/lib/ab-testing.ts`):** `statsmodels 0.14.6` 양측 Two-Proportion Z-Test, 95% 신뢰구간, Cohen's $h$, 사후 검정력 및 필요 표본 수 분석.

---

## 6. 시스템 아키텍처

1. **오프라인 Python 연구 모듈 (`research/`):** `research/requirements.txt` 기반으로 `python research/run_all_experiments.py` 실행 시 5개 연구 실험을 재현하고 `src/data/research-results.json`을 생성한다.
2. **실시간 Next.js/TypeScript 운영 웹 앱 (`src/`):** 연구에서 검증 채택된 `EWMA-Hybrid v2`를 실시간 `Diagnostics` 기본 모델로 이식(`Legacy Hybrid v1`과 전환 비교 가능)했으며, 사용자 CSV/Excel 업로드 시 실시간 지표·이상 탐지·A/B 검정·동적 Tool-Calling AI 에이전트(`/api/agent`)가 즉시 동작한다.

---

## 7. 실험 설계 및 평가 기준

- **실행 환경:** Python `3.12.7`, `numpy 2.5.4`, `pandas 2.3.3`, `scipy 1.18.1`, `scikit-learn 1.8.0`, `xgboost 3.2.0`, `statsmodels 0.14.6` (총 실행 시간: `59.9초`)
- **이상 탐지 누수 방지:** Train(Day 1–90) / Validation(Day 91–135, 튜닝 전용) / Holdout Test(Day 136–180, 최종 평가 2,025 캠페인-일자) 3분할 + 운영 모델 선정을 위한 미사용 독립 Holdout 3시드(1,215 캠페인-일자) 추가 검증.
- **성과 예측:** 5-Fold Expanding-Window Rolling Origin Backtest(70일 out-of-sample), `MAE`, `RMSE`, `MAPE`, `R²`.

---

## 8. 실제 실험 결과

### 8.1 이상 탐지 6종 모델 Holdout Test (5-Seed 평균 ± 표준편차, 2,025 캠페인-일자)

| 모델 | Precision (%) | Recall (%) | F1 Score (%) | FPR (%) | 실행시간 (ms) |
|---|---:|---:|---:|---:|---:|
| Z-Score | 39.66 | 61.31 | 47.27 | 7.14 | 4.57 |
| Isolation Forest | 72.93 | 63.63 | 67.26 | 1.91 | 743.71 |
| Legacy Hybrid v1 (Z-Score) | 61.77 | 77.40 | 68.28 | 3.77 | 7.90 |
| IQR | 69.33 | 74.20 | 71.20 | 2.49 | 6.69 |
| EWMA | 68.35 | 81.72 | 73.93 | 2.98 | 69.02 |
| **EWMA-Hybrid v2 (Production)** | **74.89** | **92.73** | **82.55** | **2.39** | **81.26** |

**미사용 독립 Holdout 3개 시드(`20261219`, `20261220`, `20261221`, 1,215 캠페인-일자) 고정 파라미터 검증 (연구 엔진 vs TS 운영 엔진 분리 측정):**
- **Python 연구 `Legacy Hybrid v1`**: Precision `60.94%`, Recall `83.67%`, F1 **`70.45%`**, FPR `3.88%` (TP 68 / FP 44 / FN 13)
- **Python 연구 `EWMA-Hybrid v2` (3-시드별 평균, Macro Mean)**: Precision **`71.74%`**, Recall **`87.38%`**, F1 **`78.37%`** (**`+7.92%p`**), FPR **`2.65%`** (TP 71 / FP 30 / FN 10, 오탐 31.8% 감소)
- **Python vs TypeScript 코어 알고리즘 Parity (`runEwmaHybridV2ParityCore`)**: **`1,215 / 1,215 (100.0%)` 일치**
- **TypeScript 실시간 운영 엔진 (`detectAnomalies`, 운영 확장 경보 CPC/ROAS 포함) 독립 실측**:
  - **전체 데이터 합산 (Micro Pooled, 1,215 캠페인-일자):** Precision **`66.36%`**, Recall **`87.65%`**, **F1 `75.53%`**, **FPR `3.17%`** (TP 71 / FP 36 / TN 1,098 / FN 10)
  - **3-시드별 평균 (Macro Mean, Python 표와 동일 집계 기준):** Precision **`67.70%`**, Recall **`87.38%`**, **F1 `75.82%`**, **FPR `3.18%`**

### 8.2 시계열 성과 예측 (5-Fold Rolling Backtest)

| 예측 대상 | 최고 모델 | RMSE | R² |
|---|---|---:|---:|
| 일일 광고비 (`spend`) | **XGBoost** | 44,737.11 | **0.9572** |
| 일일 전환 수 (`conversions`) | **XGBoost** | 9.02 | **0.7722** |
| 일일 매출 (`revenue`) | **Linear Regression (Ridge)** | 742,353.90 | **0.7782** |
| 일일 ROAS (`roas`) | **Random Forest** | 119.97 | **0.6247** |

### 8.3 SciPy SLSQP 예산 배분 최적화 (스케일링 + 해석적 Gradient + 7-Start 검증)

- **수렴 상태:** `CONVERGED_MULTISTART` (다중 초기값 **7/7개 모두 동일 해로 수렴, 해 편차 `0.0원`**, 최대 제약 오차 **`0.0`**; 수치적 다중 초기값 일치 검증 결과이며 별도 해석적 전역 최적성 증명과는 구분하여 표기)
- **전략별 모형 내 기대 매출 및 제약 충족 검증** (주간 총예산 `₩36,208,399`):
  - 균등 배분 (Equal Split): `₩159,959,390` — **제약 위반 (`Kakao Moment 상한 초과`)**
  - 기존 배분 유지 (Baseline): `₩163,232,253` — 제약 충족 (`오차 0.0`)
  - 기존 매출 비례 배분 (Proportional): `₩168,644,598` — 제약 충족 (`오차 0.0`)
  - **SciPy SLSQP 최적화:** **`₩174,943,335`** — 제약 충족 (`오차 0.0`) · 모형 내 기대 매출 차이: 기존 대비 `+7.17%`, **매출 비례 대비 `+3.73%`**, 균등 대비 `+9.37%` *(※ 수확체감 모형 시뮬레이션 수치이며 실제 집행 성과 보장 아님)*

### 8.4 AI 에이전트 실측 평가 (12문항: 기본 10 + 업로드 커스텀 데이터 2, 정답 대입 제거)

- **방식 B (결정론적 분석 엔진):** `EXECUTED` — 실제 도구·`EWMA-Hybrid v2` 탐지기를 실행해 파싱 대조한 결과:
  - **수치 정확도:** **`91.7%` (11/12)** *(Q1~Q7, Q9~Q12는 100% 일치; Q8 이상 탐지 문항에서 최근 14일 주입 정답 5건 대비 실측 탐지 12건으로 실제 통계 탐지 오탐이 정직하게 반영됨)*
  - **근거 일치율:** **`100.0%`** (도구 출력과 응답 수치 100% 일치, 근거 없는 주장 `0.0%`)
  - **도구 선택 정확도:** **`100.0%`** · **평균 실제 실행 시간:** **`60.73ms`** (이상 탐지 포함) · **API 비용:** `\$0`
- **방식 A (일반 LLM) & 방식 C (Tool-Calling AI 에이전트):** `NOT_EXECUTED` (외부 유료 API 키 미설정; `python research/agent_evaluation.py --run-live-llm --max-cost-usd 0.10` 실행 스크립트 구현 완료)

---

## 9. 결과 해석

1. **연구 → 운영 폐루프(Closed-Loop) 검증:** v2.0 실험에서 드러난 단독 EWMA(단변량 강점, 복합 이상 약점)와 Legacy Hybrid v1(복합 이상 강점, CPA_RISE 약점)의 트레이드오프를 결합해 `EWMA-Hybrid v2`를 설계했고, 미사용 독립 Holdout 3시드에서 `+7.92%p` F1 개선과 31.8% 오탐 감소를 입증하여 운영 시스템에 직접 반영했다.
2. **수치 스케일링의 중요성:** 원 단위 비스케일링 SLSQP는 유한차분 Gradient 붕괴로 조기 종료했으나, 비중 스케일링($O(1)$)과 해석적 Gradient 적용 후 7/7 다중 초기값이 `0.0원` 편차로 동일 수렴해에 도달하여 모든 제약 만족 휴리스틱을 상회했다.
3. **정직한 에이전트 평가:** Q8에서 도구 출력과 응답 간 근거 일치율은 100%이나, 실제 통계 탐지기 자체의 오탐 때문에 주입 정답과의 수치 일치율이 91.7%로 측정되어 "에이전트의 정확도는 호출하는 하위 분석 모델의 정확도에 상한을 갖는다"는 핵심 통찰을 확인했다.

---

## 10. 비즈니스 의사결정에 대한 시사점

- 광고 운영 실무에서는 연구 벤치마크로 검증된 `EWMA-Hybrid v2` 같은 경량(`81.26ms`)·저오탐(`2.65%`) 모델을 실시간 모니터링에 적용하고, AI 에이전트는 결정론적 도구 기반 근거 제시 + 담당자 승인형(Human-in-the-Loop) 제어로 운영하는 것이 가장 안전하고 효과적이다.

---

## 11. 연구의 한계

1. 합성 다중 시드 시뮬레이션 데이터에서 수행되어 실제 기업 광고 계정의 비정형 이벤트(플랫폼 장애, 품절 등)를 완전히 대변하지 못한다.
2. 외부 유료 LLM API 키 부재로 방식 A·C의 Live LLM 토큰 비용·환각률 정량 비교는 미실행(`NOT_EXECUTED`) 상태다.
3. 예산 최적화는 Adstock(이월 효과)과 매체 간 시너지를 제외한 정적 Power-law 시뮬레이션이다.
4. A/B 통계 분석의 소재 데이터는 무작위 배정(RCT)이 확인되지 않은 관찰 데이터이므로 인과효과로 단정할 수 없다.

---

## 12. 향후 발전 방향

- Adstock·Hill 포화 함수를 결합한 베이지안 MMM 기반 동적 예산 최적화 확장
- 실제 Google Ads / Meta Marketing / 네이버 검색광고 API 및 GA4 BigQuery 연동
- OpenAI / Claude / Gemini API 키 투입 및 비용 한도 내 Live LLM 3방식 벤치마크 실측 수행

---

## 13. 참고문헌 및 출처

1. Liu, F. T., Ting, K. M., & Zhou, Z.-H. (2008). Isolation Forest. *2008 Eighth IEEE International Conference on Data Mining (ICDM)*, 413–422.
2. Montgomery, D. C. (2019). *Introduction to Statistical Quality Control* (8th ed.). Wiley.
3. Chen, T., & Guestrin, C. (2016). XGBoost: A Scalable Tree Boosting System. *Proceedings of the 22nd ACM SIGKDD*, 785–794.
4. Jin, Y., Wang, Y., Sun, Y., Chan, D., & Koehler, J. (2017). Bayesian Methods for Media Mix Modeling with Carryover and Shape Effects. *Google Research Technical Report*.
5. Kraft, D. (1988). A software package for sequential quadratic programming. *DFVLR-FB 88-28*.
6. Cohen, J. (1988). *Statistical Power Analysis for the Behavioral Sciences* (2nd ed.). Lawrence Erlbaum Associates.
7. Schick, T., et al. (2023). Toolformer: Language Models Can Teach Themselves to Use Tools. *NeurIPS 2023*.
8. Kohavi, R., Tang, D., & Xu, Y. (2020). *Trustworthy Online Controlled Experiments: A Practical Guide to A/B Testing*. Cambridge University Press.
