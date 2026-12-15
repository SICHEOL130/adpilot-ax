# AdPilot AX — 최종 배포 전 검증 기록 (`AdPilot-AX-Deploy`)

> **최종 검증 일시:** 2026-12-15 (KST)  
> **기준 소스코드:** `AdPilot-AX-Deploy.zip` (이전 기준선 `SHA-256: 6d477c1270158527f2a1505fe037e7ed30e2a739a9ea4b2792acf8900e604173`)  
> **실행 환경:** Windows · Node.js `v24.16.0` (LTS, `engines.node: "24.x"`) · Next.js `15.5.29` · React `19.2.9` · SheetJS `xlsx@0.20.3` · PostCSS `8.5.35` · Vitest `5.1.2`

본 문서는 이전 버전의 테스트 기록을 재사용하지 않고, 이번 최종 배포 전 작업에서 실제로 확인·적용·실행한 보안 패치, 런타임 고정, 자동화 테스트, 프로덕션 빌드 및 브라우저 회귀 검증 결과만 기록합니다.

---

## 1. 공식 보안 공지 확인 및 `npm audit` 0건 달성 내역

### 1-1. SheetJS (`xlsx`) 공식 보안 패치 적용
- **문제:** 공개 npm 레지스트리의 `xlsx@0.18.5`는 업데이트가 중단되어 High 취약점 2건(`GHSA-4r6h-8v6p-xvw6` Prototype Pollution `<0.19.3`, `GHSA-5pgg-2g8v-p4x9` ReDoS `<0.20.2`)이 잔존.
- **조치:** SheetJS 공식 배포처(`cdn.sheetjs.com`)에서 최신 안정 버전(`0.20.3`, `xlsx-latest.tgz`와 동일 바이트 크기 `2,409,319 bytes`, `0.20.4` 미존재 확인)을 검증한 뒤 `package.json`에 버전 고정 tarball URL을 지정하고 `package-lock.json`을 동기화.
  - `"xlsx": "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz"`
- **결과:** `xlsx` 관련 취약점 2건 완전 해소, 기존 `parseAdDataFile` / `recordsToXlsxBuffer` / Excel 시리얼 날짜 파싱 100% 호환 확인.

### 1-2. Next.js 및 React 공식 보안 공지 확인
- **Next.js (`next@15.5.29`):** npm `backport` 태그 최신 안정 버전(`15.5.29`, 2027-01-31까지 공식 보안 유지보수). Next.js 15 라인의 주요 보안 공지(CVE-2025-29927, CVE-2025-55182 React2Shell, CVE-2025-55183/55184/67779 및 2026년 15.5.x 백포트 보안 패치)가 반영되어 있으며, App Router/RSC 런타임 취약점 `0건`. *(참고: Next.js `latest`는 메이저 버전 `16.5.1`이며, 본 프로젝트는 기능·구조 불변 원칙에 따라 15.5.x 보안 백포트 최신 라인을 유지.)*
- **React (`react@19.2.9`, `react-dom@19.2.9`):** React 19 공식 보안 공지 패치 기준(`19.0.9`, `19.1.10`, `19.2.9`, `19.3.1` 이상)을 충족하는 19.2 최신 패치 버전(`19.2.9`) 적용. *(npm `latest`는 `19.3.1`.)*

### 1-3. 남아 있던 `npm audit` 취약점 검토 및 해결
- **검토 대상:** 직전 버전에서 남아 있던 `3 vulnerabilities (1 moderate, 2 high)` 중 `node_modules/next/node_modules/postcss <=8.5.22` (GHSA-qx2v-qp2m-jg93, GHSA-6g55-p6wh-862q, GHSA-fxqj-rqcc-2cmp, GHSA-r28c-9q8g-f849) 및 이에 따른 `next` 간접 경보.
- **원인 및 해결:** `next@15.5.29`가 `postcss: "8.4.31"`을 고정 참조해 중첩 설치되던 구조를 `package.json`의 `"devDependencies": { "postcss": "^8.5.35" }` 및 `"overrides": { "postcss": "^8.5.35" }`로 단일화.
- **검증 결과:**
  - `node_modules/postcss` = `8.5.35`, `node_modules/next/node_modules/postcss` 중첩 디렉터리 미존재(`false`)
  - **`npm audit` 결과:** `10건` → `3건` → **`found 0 vulnerabilities` (Critical 0, High 0, Moderate 0, Low 0)**

---

## 2. Node.js 24 LTS 런타임 및 무료 배포 구성

- **런타임 고정:**
  - `package.json`: `"engines": { "node": "24.x" }` (Vercel 프로젝트 대시보드 설정보다 우선 적용되는 공식 권장 포맷)
  - `.nvmrc` 및 `.node-version`: `24`
  - `@types/node`: `^22.10.0` → **`^24.1.0`** (`24.19.5` 설치, TypeScript `5.7.2` 타입 검사 통과)
- **무료 배포(GitHub Free + Vercel Hobby) 보호 설정:**
  - `.env.example` 및 코드 기본값 `ENABLE_LIVE_LLM=false` 유지 (비용 0원 결정론적 데모 모드)
  - `vercel.json`: `"framework": "nextjs"`, `"regions": ["icn1"]`, `/api/*` `Cache-Control: no-store, max-age=0` & `X-Content-Type-Options: nosniff`
  - `.gitignore`: `node_modules/`, `.next/`, `.vercel/`, `.env*`, `tsconfig.tsbuildinfo` 제외 확인

---

## 3. 정량 자동화 검증 실행 결과 (Node.js `v24.16.0` · SheetJS `0.20.3`)

| 검증 명령 | 실행 결과 | 핵심 출력 요약 |
|---|---|---|
| `npm --prefix adpilot-ax ci` | **PASS (exit 0)** | `added 170 packages, and audited 171 packages in 52s`, `found 0 vulnerabilities` |
| `npm --prefix adpilot-ax audit` | **PASS (exit 0)** | `found 0 vulnerabilities` (Critical/High/Moderate/Low 모두 `0건`) |
| `npm --prefix adpilot-ax test` | **PASS (47/47)** | 5개 테스트 파일 전체 통과 (`1.57s`): `research.test.ts` (4), `engine-parity.test.ts` (2), `adpilot.test.ts` (7), `quality-regression.test.ts` (21), `agent-ts-eval.test.ts` (13) |
| `tsc -p tsconfig.json --noEmit` | **PASS (0 error)** | `@types/node@24.19.5` · `xlsx@0.20.3` 기준 엄격 타입 검사 오류 `0건` |
| `npm --prefix adpilot-ax run build` | **PASS (0 error)** | `Next.js 15.5.29` 프로덕션 빌드(`12.7s`)·린트·타입·정적 페이지(`6/6`) 생성 성공, 경고 `0건` |

### 핵심 데이터 정합성·회귀 검증 항목 (Vitest 47/47 통과)
1. **GA4 전환·매출 개별 출처 관리:** `ga4ConversionsSource` / `ga4RevenueSource` 독립 판정 및 `mixed` 상태 분리.
2. **SheetJS `0.20.3` CSV·Excel 왕복 정합성:** `recordsToCsv()` 및 `recordsToXlsxBuffer()` 출력 파일 재업로드 시 `ga4_conversions_source`, `ga4_revenue_source`, `sub_channel` 100% 보존.
3. **GA4 대체값 정합성 판정 차단:** `fallback` 행은 `ga4DiscrepancyPct = null`, `GA4_DISCREPANCY` 미발생, 화면·HTML 보고서 동일 기준 적용.
4. **기간 비교 전체 날짜 범위 검증:** 현재·이전 기간 모두 요청된 전체 달력 날짜를 충족할 때만 증감률 산출, 누락 시 `N/A` + 누락 날짜 사유 표기.
5. **TS 운영 엔진 검증 JSON 동적 연동:** `src/data/ts-production-validation.json` (Parity `1,215/1,215 = 100%`, Micro F1 `75.53%`, Macro F1 `75.82%`) 동적 로드 및 실행 결과 일치 검증.

---

## 4. 실제 브라우저 회귀 테스트 결과 (`http://localhost:3100`)

- **테스트 서버:** `Next.js 15.5.29` 프로덕션 빌드 (`npm run start -- -p 3100`, `ENABLE_LIVE_LLM=false`)
- **오류 수집 결과:** 콘솔 오류 `0건`, 페이지 오류 `0건`, 4xx/5xx 네트워크 오류 `0건`.
- **데스크톱 (`1440×900`) 회귀 검증:**
  - `Data Sources` CSV(`adpilot_ax_demo_90d_seed_20261214.csv`) 및 Excel(`adpilot_ax_demo_90d_seed_20261214.xlsx`) 다운로드 정상 트리거.
  - `xlsx_0203_partial.csv` 업로드: `5행` 반영, `GA4 전환 4/5 · 매출 3/5 실측` 분리 표기, `Overview(7일)` 누락 날짜(`2026-12-11`, `2026-12-13`) 사유 및 KPI `N/A` 표시 확인.
  - `xlsx_0203_fallback.xlsx` (SheetJS `0.20.3` 생성 파일) 업로드: `4행` 정상 파싱, `전환 0/4 · 매출 0/4 실측` 및 `(대체)` 라벨 확인, `Diagnostics`에서 `GA4_DISCREPANCY` `0건` 확인.
  - `DEMO 데이터로 복원`: 90일 DEMO 데이터(`1,350행`) 정상 복원.
  - `Overview`, `AI Agent` (`/api/agent` HTTP `200`, 5개 도구·3단 카드), `Reports` (주간 보고서 생성·HTML 저장 트리거), `Research Lab` (동적 4열 스트립 및 6개 탭 전환) 모두 정상 작동.
- **모바일 (`390×844`) 회귀 검증:**
  - `Overview`, 모바일 햄버거 메뉴 열기 → `Data Sources`, `About Project` 모두 `bodyWidth 384px <= 390px` (가로 넘침·깨짐 `0건`).

---

## 5. 실제 공개 배포 상태

- **무료 배포 준비:** 완료 (`GitHub Free` + `Vercel Hobby`, `Node.js 24.x LTS`, `ENABLE_LIVE_LLM=false`, `npm audit 0 vulnerabilities`).
- **공개 URL 배포 대기 사유:** 현재 로컬 환경에 `git`, `gh`, `vercel` CLI 및 사용자 GitHub/Vercel 계정이 연결되어 있지 않으며, 사용자 승인 및 계정 연결 후 실제 공개 배포를 진행합니다.
