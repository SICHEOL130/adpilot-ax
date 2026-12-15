import { NextRequest, NextResponse } from "next/server";
import {
  AGENT_TOOL_DEFINITIONS,
  AgentContext,
  executeAgentToolByName,
  runAgentWithTools,
} from "@/lib/agent-tools";
import {
  checkGlobalLlmQuotaShared,
  checkRateLimitShared,
  isDistributedStoreConfigured,
  recordGlobalLlmUsageShared,
} from "@/lib/rate-limit";
import { MAX_UPLOAD_ROWS } from "@/lib/csv-parser";
import {
  generateDemoAdRecords,
  getDemoCampaignSettings,
} from "@/lib/seed-data";
import {
  AgentToolCall,
  AnomalyThresholds,
  CampaignSetting,
  DailyAdRecord,
  DataSourceMode,
} from "@/lib/types";

function detectActiveProvider(): {
  mode: "live-ai" | "demo-deterministic";
  provider: string;
  supportsDynamicToolCalling: boolean;
} {
  // 공개 데모 기본값은 비용이 발생하지 않는 결정론적 데모 모드 (ENABLE_LIVE_LLM=true 명시 시에만 유료 API 호출)
  const liveEnabled = process.env.ENABLE_LIVE_LLM === "true";
  if (!liveEnabled) {
    return {
      mode: "demo-deterministic",
      provider:
        "Deterministic Tool-Calling Demo Mode (공개 데모 비용 보호 기본값: ENABLE_LIVE_LLM=false)",
      supportsDynamicToolCalling: false,
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      mode: "live-ai",
      provider: `OpenAI (${process.env.OPENAI_MODEL || "gpt-4o-mini"}) — Dynamic Tool-Calling`,
      supportsDynamicToolCalling: true,
    };
  }
  if (process.env.GEMINI_API_KEY) {
    return {
      mode: "live-ai",
      provider: `Gemini (${process.env.GEMINI_MODEL || "gemini-2.0-flash"})`,
      supportsDynamicToolCalling: false,
    };
  }
  if (process.env.ANTHROPIC_API_KEY) {
    return {
      mode: "live-ai",
      provider: `Anthropic (${process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-latest"})`,
      supportsDynamicToolCalling: false,
    };
  }
  return {
    mode: "demo-deterministic",
    provider: "Deterministic Tool-Calling Engine (LLM API 키 미설정)",
    supportsDynamicToolCalling: false,
  };
}

/**
 * 실제 OpenAI Function / Tool-Calling 2-Step 루프:
 * 1) LLM이 질문에 적합한 분석 도구와 매개변수를 자율 선택
 * 2) 서버에서 결정론적 분석 도구를 실제 실행
 * 3) 도구 결과를 LLM에 전달해 최종 해석 응답 생성
 */
async function runOpenAIDynamicToolCalling(
  question: string,
  ctx: AgentContext
): Promise<{ answer: string; toolCalls: AgentToolCall[] } | null> {
  if (!process.env.OPENAI_API_KEY) return null;
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  const maxTokens = Math.min(
    1400,
    Number(process.env.MAX_AI_TOKENS_PER_REQUEST || 1000)
  );
  const systemPrompt =
    "너는 비즈니스 애널리틱스 기반 디지털 광고 운영 AI 에이전트다. 반드시 제공된 분석 도구를 호출해 실제 수치를 확인한 뒤 한국어로 간결하고 정확하게 답하라. 제공되지 않은 수치를 지어내지 말고, 확인된 사실과 추론을 구분하며, 실제 예산·입찰 변경은 담당자 승인이 필요함을 명시하라.";

  try {
    const firstRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: maxTokens,
        tools: AGENT_TOOL_DEFINITIONS,
        tool_choice: "auto",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: question },
        ],
      }),
    });
    if (!firstRes.ok) return null;
    const firstJson = await firstRes.json();
    const assistantMsg = firstJson?.choices?.[0]?.message;
    if (!assistantMsg) return null;

    const requestedCalls = assistantMsg.tool_calls;
    if (!Array.isArray(requestedCalls) || requestedCalls.length === 0) {
      return null; // 도구를 호출하지 않으면 결정론적 폴백으로 안전 처리
    }

    const executedLogs: AgentToolCall[] = [];
    const toolMessages: Array<{
      role: "tool";
      tool_call_id: string;
      content: string;
    }> = [];

    for (const tc of requestedCalls.slice(0, 5)) {
      const fnName = tc?.function?.name;
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(tc?.function?.arguments || "{}");
      } catch {
        parsedArgs = {};
      }
      const log = executeAgentToolByName(fnName, parsedArgs, ctx);
      executedLogs.push(log);
      toolMessages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify({
          summary: log.resultSummary,
          output: log.rawSnippet,
        }),
      });
    }

    const secondRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: question },
          assistantMsg,
          ...toolMessages,
        ],
      }),
    });
    if (!secondRes.ok) return null;
    const secondJson = await secondRes.json();
    const finalText = secondJson?.choices?.[0]?.message?.content?.trim();
    if (!finalText) return null;

    return { answer: finalText, toolCalls: executedLogs };
  } catch {
    return null;
  }
}

async function enhanceWithOtherLLM(
  question: string,
  toolEvidenceJson: string
): Promise<string | null> {
  const maxTokens = Math.min(
    1400,
    Number(process.env.MAX_AI_TOKENS_PER_REQUEST || 1000)
  );
  const systemPrompt =
    "너는 시니어 퍼포먼스 마케팅 AX 엔지니어다. 반드시 제공된 결정론적 도구 실행 결과(JSON)의 수치만 인용하여 한국어로 간결하고 명확하게 답하라.";

  try {
    if (process.env.GEMINI_API_KEY) {
      const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: `${systemPrompt}\n\n질문: ${question}\n\n도구 실행 결과:\n${toolEvidenceJson}`,
                  },
                ],
              },
            ],
            generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens },
          }),
        }
      );
      if (!res.ok) return null;
      const json = await res.json();
      return json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    }

    if (process.env.ANTHROPIC_API_KEY) {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": process.env.ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-latest",
          max_tokens: maxTokens,
          system: systemPrompt,
          messages: [
            {
              role: "user",
              content: `질문: ${question}\n\n도구 실행 결과:\n${toolEvidenceJson}`,
            },
          ],
        }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json?.content?.[0]?.text?.trim() || null;
    }
  } catch {
    return null;
  }
  return null;
}

export async function GET() {
  const status = detectActiveProvider();
  return NextResponse.json({
    ...status,
    maxRecordsSupported: MAX_UPLOAD_ROWS,
    distributedQuotaConfigured: isDistributedStoreConfigured(),
    externalWebhookConfigured: Boolean(
      process.env.SLACK_WEBHOOK_URL || process.env.N8N_WEBHOOK_URL
    ),
  });
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local-demo";
  const rate = await checkRateLimitShared(`agent:${ip}`);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `요청 한도를 초과했습니다. ${rate.resetInSec}초 후 다시 시도해 주세요.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const question = String(body?.question ?? "").trim();
    if (!question || question.length > 500) {
      return NextResponse.json(
        { error: "질문은 1~500자 이내로 입력해 주세요." },
        { status: 400 }
      );
    }

    // CSV 업로드 제한(MAX_UPLOAD_ROWS = 20,000행)과 AI Agent 서버 처리 제한을 정확히 일치시키고,
    // 초과 시 조용히 자르지 않고 사용자에게 명확한 오류를 반환합니다.
    if (
      Array.isArray(body?.records) &&
      body.records.length > MAX_UPLOAD_ROWS
    ) {
      return NextResponse.json(
        {
          error: `전송된 광고 데이터(${body.records.length.toLocaleString()}행)가 서버 최대 처리 한도(${MAX_UPLOAD_ROWS.toLocaleString()}행)를 초과했습니다. 기간을 나누어 업로드해 주세요.`,
        },
        { status: 400 }
      );
    }

    const records: DailyAdRecord[] =
      Array.isArray(body?.records) && body.records.length > 0
        ? body.records
        : generateDemoAdRecords();

    const campaigns: CampaignSetting[] =
      Array.isArray(body?.campaigns)
        ? body.campaigns.slice(0, 500)
        : body?.dataSourceMode === "uploaded" ? [] : getDemoCampaignSettings();

    const thresholds: AnomalyThresholds | undefined = body?.thresholds;
    const dataSourceMode: DataSourceMode =
      body?.dataSourceMode === "uploaded" ? "uploaded" : "demo";

    const ctx: AgentContext = {
      records,
      campaigns,
      thresholds,
      dataSourceMode,
    };

    // 1단계: 결정론적 분석 구조(사실/추론/가설/승인 조치안) 확보
    const deterministic = runAgentWithTools(question, ctx);
    const providerInfo = detectActiveProvider();

    let finalAnswer = deterministic.answer;
    let finalToolCalls = deterministic.toolCalls;
    let usedMode = providerInfo.mode;
    let usedProvider = providerInfo.provider;

    // 2단계: Live LLM 활성 + 다중 인스턴스 공유 일일 요청량/비용 한도 통과 시에만 실제 LLM 호출
    let finalSections = deterministic.sections;
    if (providerInfo.mode === "live-ai") {
      const quota = await checkGlobalLlmQuotaShared();
      if (!quota.allowed) {
        usedMode = "demo-deterministic";
        usedProvider =
          quota.reason || "공유 일일 비용 한도 또는 저장소 미설정으로 데모 모드 전환";
      } else if (process.env.OPENAI_API_KEY) {
        const dynamicOut = await runOpenAIDynamicToolCalling(question, ctx);
        if (dynamicOut) {
          await recordGlobalLlmUsageShared(0.002);
          finalAnswer = dynamicOut.answer;
          finalToolCalls = dynamicOut.toolCalls;
          finalSections = {
            verifiedFacts: dynamicOut.toolCalls.map(
              (t) => `[${t.toolName}] ${t.resultSummary}`
            ),
            dataInferences: deterministic.sections.dataInferences,
            hypothesesToVerify: deterministic.sections.hypothesesToVerify,
          };
        } else {
          usedMode = "demo-deterministic";
          usedProvider =
            "Deterministic Fallback (OpenAI Tool-Calling 호출 실패)";
        }
      } else {
        const evidencePayload = JSON.stringify(
          {
            toolCalls: deterministic.toolCalls.map((t) => ({
              toolName: t.toolName,
              summary: t.resultSummary,
              snippet: t.rawSnippet,
            })),
            verifiedFacts: deterministic.sections.verifiedFacts,
          },
          null,
          2
        ).slice(0, 6000);
        const llmText = await enhanceWithOtherLLM(question, evidencePayload);
        if (llmText) {
          await recordGlobalLlmUsageShared(0.002);
          finalAnswer = llmText;
        } else {
          usedMode = "demo-deterministic";
          usedProvider = "Deterministic Fallback (LLM 호출 실패)";
        }
      }
    }

    return NextResponse.json({
      answer: finalAnswer,
      mode: usedMode,
      provider: usedProvider,
      toolCalls: finalToolCalls,
      sections: finalSections,
      proposals: deterministic.proposals,
      rateLimitRemaining: rate.remaining,
    });
  } catch {
    return NextResponse.json(
      { error: "요청 처리 중 오류가 발생했습니다. 입력 형식을 확인해 주세요." },
      { status: 500 }
    );
  }
}
