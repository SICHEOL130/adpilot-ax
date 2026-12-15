# AdPilot AX — 최종 테스트 결과 및 실측 벤치마크 검증 문서

본 문서는 **AdPilot AX**(비즈니스 애널리틱스 전공 연계 개인 연구 프로젝트)의 데이터 분석 정확성 검증, 단위·통합 테스트, Python-TS 엔진 일치(Parity) 및 TS 운영 엔진 독립 실측, 다중 프로세스 재현성 검증, Python 연구 벤치마크, 그리고 브라우저 실사용 QA에서 **실제로 실행하여 측정한 결과만** 기록합니다.

---

## 1. Python 연구 엔진 vs TypeScript 운영 엔진 일치 및 독립 측정

- **테스트 파일:** `tests/engine-parity.test.ts` (독립 Holdout 3시드 `20261219`~`20261221`, 총 `1,215` 캠페인-일자)
- **코어 알고리즘 Parity (`runEwmaHybridV2ParityCore` vs Python `predict_ewma_hybrid_v2`):** **`1,215 / 1,215 (100.0%)` 일치**
- **Python 연구 엔진 실측 (`EWMA-Hybrid v2`, 3-시드별 평균 Macro Mean):** Precision `71.74%`, Recall `87.38%`, F1 **`78.37%`**, FPR `2.65%` (TP 71 / FP 30 / TN 1,104 / FN 10)
- **TypeScript 실시간 운영 엔진 독립 실측 (`detectAnomalies`, 확장 경보 CPC/ROAS 포함):**
  - **전체 데이터 합산 (Micro Pooled, 1,215 캠페인-일자):** Precision **`66.36%`**, Recall **`87.65%`**, F1 **`75.53%`**, FPR **`3.17%`** (TP 71 / FP 36 / TN 1,098 / FN 10)
  - **3-시드별 평균 (Macro Mean):** Precision **`67.70%`**, Recall **`87.38%`**, F1 **`75.82%`**, FPR **`3.18%`**

---

## 2. 데이터 재현성 검증 (`PYTHONHASHSEED` 교차 검증)

- `research/data_generator.py`에서 Python 무작위 `hash()` 제거 → SHA-256 결정론적 위상 적용
- 별도 프로세스 실행 비교 (`seed = 20261214`, 1,620 캠페인-일자 CSV):
  - `PYTHONHASHSEED=1` SHA-256: `bfee4cc680bb04b5b4b2c079af249bdffe6df0715d76bbd084e9a9e3364bae5e`
  - `PYTHONHASHSEED=999` SHA-256: `bfee4cc680bb04b5b4b2c079af249bdffe6df0715d76bbd084e9a9e3364bae5e`
  - **결과: 100% 동일 (재현성 검증 완료)**

---

## 3. Python 연구 파이프라인 실측 결과 (`python research/run_all_experiments.py`)

- **실행 환경:** Python `3.12.7`, `numpy 2.5.4`, `pandas 2.3.3`, `scipy 1.18.1`, `scikit-learn 1.8.0`, `xgboost 3.2.0`, `statsmodels 0.14.6` (`59.9s`)
- **이상 탐지 6종 (5 Seeds, 2,025 캠페인-일자):**
  - **EWMA-Hybrid v2 (운영 기본):** Precision `74.89%`, Recall `92.73%`, **F1 `82.55%`**, FPR `2.39%` (`81.26ms`)
  - EWMA: F1 `73.93%` / IQR: F1 `71.20%` / Legacy Hybrid v1: F1 `68.28%` / Isolation Forest: F1 `67.26%` / Z-Score: F1 `47.27%`
- **독립 Holdout 3시드(`20261219`~`20261221`, 1,215 캠페인-일자) 운영 모델 검증:**
  - `Legacy Hybrid v1`: F1 `70.45%`, FPR `3.88%` (FP 44건)
  - **`EWMA-Hybrid v2`**: **F1 `78.37%` (`+7.92%p`)**, **FPR `2.65%`** (FP 30건, 오탐 31.8% 감소)
- **시계열 성과 예측 (5-Fold Rolling Backtest):**
  - `spend` XGBoost `R²=0.9572` / `conversions` XGBoost `R²=0.7722` / `revenue` Linear Regression `R²=0.7782` / `roas` Random Forest `R²=0.6247`
- **SciPy SLSQP 예산 최적화 (Scaled + Analytic Gradient + 7-Start):**
  - `CONVERGED_MULTISTART`, 7/7 다중 초기값 동일 수렴 (해 편차 `0.0원`, 제약 오차 `0.0`)
  - 모형 내 기대 매출: `Equal (1.60억, 제약 위반)` < `Baseline (1.63억)` < `Proportional (1.69억)` < **`SLSQP (1.75억, 기존 대비 +7.17% / 비례 대비 +3.73%)`** *(※ 시뮬레이션 모형 결과이며 실제 집행 성과 보장 아님)*
- **결정론적 분석 엔진 평가 (Python 12문항 실측):**
  - 방식 B(결정론적 엔진): 수치 정확도 **`91.7%` (11/12)**, 근거 일치율 **`100.0%`**, 도구 선택 **`100.0%`**, 평균 실제 실행시간 **`60.73ms`**
  - 방식 A·C(Live LLM): 외부 유료 API 키 미설정 환경으로 **`NOT_EXECUTED`** 상태 유지

---

## 4. 이전 release 버전의 데이터 분석 정확성 · 단위/통합 테스트 · 타입/빌드 검증

아래 26개 테스트와 브라우저 기록은 수정 전 `adpilot-ax-release.zip`에 포함된 기존 기록이다. 개선 버전의 전체 빌드·브라우저 재검증은 별도로 필요하다.

- **Vitest (`npm test`):** `tests/adpilot.test.ts` (7) + `tests/research.test.ts` (4) + `tests/engine-parity.test.ts` (2) + `tests/agent-ts-eval.test.ts` (13) + `tests/quality-regression.test.ts` (9) = **5개 파일, 35개 테스트 전체 통과**
  - **날짜·기간 정확성:** 존재하지 않는 날짜(`2026년 2월 30일`, `2026-04-31`, `2026-13-01`) 오류 안내, 시작일>종료일 역전(`2026-11-20~2026-11-10`) 오류 안내, 보유 기간 외/부분 일치·일자 누락 안내, 이전 비교기간 부족 시 변화율 미산출 검증
  - **매체·캠페인·데이터 분리 정확성:** 미지원/누락 매체 거부, 캠페인명 추론 금지 및 명시 `channel`/`sub_channel` 기반 인스타그램·페이스북 한정 분석, 상충 세부 매체 제외, 업로드 시 샘플 설정·검색어·보고서·워크플로우 완전 분리 검증
  - **CSV/Excel·지표 정확성:** BOM 없는 UTF-8 한글 CSV 디코딩, CSV 및 Excel(`.xlsx`) `sub_channel` 보존 왕복, 잘못된 날짜(`2026-02-30`) 행 자동 제외·경고, 11개 광고 성과 지표(Spend, Revenue, Imp, Clicks, Conv, CTR, CPC, CPM, CPA, CVR, ROAS) + GA4 괴리율 + 0 나누기 안전 처리 전수 검증
- **TypeScript (`tsc --noEmit`) & 프로덕션 빌드 (`npm run build`):** 오류 0건
- **실제 브라우저 검증 (데스크톱 & 모바일):** 10개 전체 메뉴, 커스텀 기간 오류/경고 배너, 빈 데이터 상태, CSV 업로드, AI Agent(존재하지 않는 날짜·기간 역전·인스타그램 세부 매체 차단), Diagnostics, Creative Studio, Automation, Reports, Research Lab 6개 탭 정상 동작 및 콘솔/네트워크 오류 0건 확인


## Complete 버전 후속 입력·통계·자동화 품질 보완

기준: `adpilot-ax-complete.zip`. 신규 기능 확장 및 API 관련 코드 변경 없음. Python 연구 코드와 사전 계산 연구 결과는 그대로 유지했다. 아래 검증은 이 후속 버전에 대한 것이며, 앞 절의 35개 Vitest/빌드/브라우저 결과는 기존 complete 버전 개발자의 기록이다.

- CSV/Excel 공통 행 정규화: 제공된 지표의 잘못된 숫자 형식, 음수, 비유한값, 소수 노출/클릭 수 및 노출보다 큰 클릭 수를 제외하고 행 번호와 원인을 표시. 정상 원화/천 단위 쉼표/목표 ROAS 퍼센트 형식은 지원. 모든 행이 잘못된 경우 업로드 실패로 안내한다. 누락된 선택 지표의 기존 기본값은 유지한다. 분수·복수 전환은 귀속 방식에 따라 유효할 수 있어 보존한다.
- 실시간 A/B 검정: 비율 검정 입력이 양의 정수 시행 수와 0~시행 수의 정수 성공 수인지 확인. 양 그룹의 관측 및 합동 기대 성공/실패 빈도가 각각 10 이상이라는 보수적 기준을 적용하고, 위반 시 p-value·유의성·신뢰구간을 표시하지 않는다. 관찰 데이터의 인과효과를 주장하지 않는다. Python 사전 연구 결과는 변경하지 않았다.
- 자동화: 실제 기본 모델(EWMA-Hybrid v2)로 명칭 통일. 설정이 없으면 검수 단계를 `skipped`로 기록하고 일간 파이프라인은 `partial`로 표시한다. 설정 없는 QA/소재 워크플로우는 실행 보류. 보고서 화면 및 HTML 출력에도 미검수 표시.
- 회귀 테스트 7개를 `tests/quality-regression.test.ts`에 추가했다.

### 후속 버전 직접 실행 검증

설치된 TypeScript와 Node.js를 사용해 핵심 분석 모듈 strict 컴파일 및 Node assert 검증을 수행했다. XLSX 의존성은 임시 타입 선언과 호출 시 오류를 내는 스텁을 사용했으며, 파일 디코딩 자체가 아니라 파싱된 행 입력(`parseAdDataRows`)을 검증했다. 임시 스텁은 배포 파일에 포함하지 않았다.

| 검증 항목 | 결과 |
|---|---|
| 잘못된 지표 13종 제외 및 경고 | PASS |
| 정상 서식 숫자·분수 전환 보존 | PASS |
| CTR 100% 초과, 노출 0과 클릭 양수, 전체 무효 행 처리 | PASS |
| 누락 선택 컬럼 기본값 유지 | PASS |
| 표본 부족 및 비율 검정 불가능 입력 차단 | PASS |
| 정상 A/B 검정 및 입력에 따른 p-value 변경 | PASS (p=0.0002189926 / 동일 비율 p≈1) |
| 일간 자동화 부분 완료 및 HTML 미검수 표시 | PASS |
| 설정 필수 QA/소재 자동화 실행 보류 | PASS |
| 정상 샘플 자동화 유지 및 모델 명칭 | PASS |
| 기존 CSV 1,350행 전부 승인, 광고비 총합 일치 (Python CSV 디코딩 후 행 검증) | PASS |
| 데이터 변경에 따른 ROAS 400%→150% 및 에이전트 응답 변경 | PASS |

핵심 검증 **11/11 PASS**. 변경된 UI TSX 4개와 테스트 파일의 TypeScript 구문 검사도 통과. npm 패키지가 설치되어 있지 않아 최신 버전의 전체 Vitest, 전체 타입 검사, 프로덕션 빌드, 실제 CSV/Excel 파일 디코딩 및 브라우저 검사는 재실행하지 못했다. 배포 전에 해당 항목을 확인할 것. 기존 Python 연구 실험은 변경하지 않아 다시 실행하지 않았다.
