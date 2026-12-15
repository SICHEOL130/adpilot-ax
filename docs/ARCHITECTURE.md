# AdPilot AX — 시스템 아키텍처 문서

## 1. 아키텍처 개요

**AdPilot AX**는 광고 운영 현장에서 매일 반복되는 데이터 통합, 성과 이상 탐지, 캠페인 세팅 검수, 원인 진단, 소재 변형/검수, 리포트 작성 업무를 자동화하기 위해 설계된 B2B SaaS 웹 애플리케이션입니다.

핵심 설계 원칙은 다음 세 가지입니다.
1. **계산과 해석의 분리 (Deterministic Core + LLM Interpretation)**: 광고 지표 산출, EWMA-Hybrid v2 이상 탐지, 10종 규칙 기반 세팅 검수는 100% 결정론적 코드로 실행해 산술 환각을 차단합니다.
2. **승인형 자동화 (Human-in-the-Loop)**: AI 에이전트는 광고비·입찰을 직접 변경하지 않고, 계산 근거와 함께 승인 대기 조치안을 제안하여 담당자 검토 후 반영하는 안전 구조를 따릅니다.
3. **투명한 데모/연동 경계**: 실제 광고 매체 API나 외부 알림 Webhook이 연결되지 않은 항목은 허위로 연동 표시하지 않고 `DEMO DATA` / `시뮬레이션` 상태를 UI에 명시합니다.

---

## 2. 계층별 아키텍처

```mermaid
flowchart LR
  subgraph Ingestion["1. Data Ingestion Layer"]
    S["90일 시드 생성기<br/>(Mulberry32, Seed 20261214)"]
    U["CSV / Excel 업로드<br/>(SheetJS Parser)"]
  end

  subgraph Core["2. Deterministic Analytics & QA Engine"]
    M["지표 계산 엔진<br/>(CTR/CPC/CPM/CPA/CVR/ROAS/GA4)"]
    A["하이브리드 이상 탐지<br/>(강건 EWMA + 도메인 규칙)"]
    Q["캠페인 세팅 검수<br/>(10종 규칙 · URL 구문 검증)"]
    K["검색어 최적화 &<br/>예산 수확체감 시뮬레이터"]
  end

  subgraph Agent["3. AI Agent & Creative Engine"]
    T["8종 결정론적 분석 도구<br/>(Tool-Calling Layer)"]
    L["LLM 해석 계층<br/>(OpenAI / Gemini / Claude<br/>미설정 시 Demo 모드)"]
    C["Creative Studio<br/>(매체 규격 + 금칙어 검수)"]
  end

  subgraph Delivery["4. AX Delivery & Integration"]
    UI["9개 메뉴 B2B SaaS UI<br/>(Next.js + Recharts)"]
    R["8섹션 자동 리포트<br/>(HTML / PDF 인쇄)"]
    W["Automation Center &<br/>n8n JSON 워크플로우"]
  end

  S --> M
  U --> M
  M --> A
  M --> K
  A --> T
  Q --> T
  K --> T
  T --> L
  L --> UI
  C --> UI
  A --> R
  Q --> R
  R --> UI
  W --> UI
```

---

## 3. AI 에이전트 Tool-Calling 흐름

1. 사용자가 자연어 질문을 `/api/agent` (`POST`)로 전송합니다.
2. 서버 API 라우트에서 IP 기반 분당 요청 제한(`checkRateLimit`)과 입력 길이(≤500자) 검증을 수행합니다.
3. 결정론적 도구 실행 계층(`src/lib/agent-tools.ts`)이 질문 의도에 따라 필요한 분석 도구를 호출하고 실행 시간(ms) 및 원시 출력 스니펫을 기록합니다.
   - `compare_periods`: 최근 7일 vs 이전 7일 핵심 지표 변화율 계산
   - `get_campaign_performance`: 캠페인별 ROAS·CPA·예산 소진율 집계
   - `get_detected_anomalies`: 하이브리드 이상 탐지 결과 및 탐지 근거 조회
   - `calculate_kpi_breakdown`: 4매체 KPI 및 GA4 괴리율 산출
   - `compare_creatives`: 소재별 성과 상위/하위 비교
   - `run_campaign_audit`: 10종 세팅 오류 검수 실행
   - `simulate_extra_budget`: 추가 예산 수확체감 배분 시뮬레이션
   - `generate_ops_report`: 일간 운영 브리핑 즉시 생성
4. 서버 환경변수(`OPENAI_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`)가 존재하면 도구 실행 결과(JSON)만 컨텍스트로 전달해 LLM 해석을 보강하고, 미설정 시 `demo-deterministic` 모드를 명시해 도구 기반 구조화 답변을 반환합니다.
5. 모든 응답은 **[1. 확인된 사실 / 2. 데이터 기반 추론 / 3. 추가 검증 가설]** 및 **담당자 승인 대기 조치안**으로 구분됩니다.

---

## 4. 디렉토리 구조

```text
adpilot-ax/
├─ src/
│  ├─ app/
│  │  ├─ api/agent/route.ts         # AI 에이전트 API (Rate limit + 서버 키 격리)
│  │  ├─ api/creative/route.ts      # 크리에이티브 생성 및 자동 검수 API
│  │  ├─ globals.css                # 디자인 시스템 전역 스타일
│  │  ├─ layout.tsx                 # 루트 메타데이터 및 레이아웃
│  │  └─ page.tsx                   # 9개 메뉴 SaaS 앱 셸
│  ├─ components/
│  │  ├─ Sidebar.tsx                # 좌측 9개 메뉴 네비게이션
│  │  ├─ TopBar.tsx                 # 글로벌 기간/매체 필터 및 알림 바
│  │  └─ views/                     # 9개 페이지 뷰 컴포넌트
│  ├─ context/AdPilotContext.tsx    # 전역 상태(업로드/필터/임계값/리포트 동기화)
│  └─ lib/                          # 결정론적 분석·탐지·검수·에이전트·리포트 엔진
├─ automations/n8n/                 # 실제 가져오기 가능한 n8n 워크플로우 JSON
├─ data/sample_ads_90d.csv          # 90일 시뮬레이션 광고 데이터 CSV (1,350행)
├─ scripts/export_and_verify.py     # Python CSV 생성 및 독립 교차 검증 스크립트
├─ tests/adpilot.test.ts            # Vitest 단위·통합 테스트 (7개 스위트)
└─ docs/                            # 아키텍처, 연구 보고서, 검증 결과 및 품질 검수 문서
```
