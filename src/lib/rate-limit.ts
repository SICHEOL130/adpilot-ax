/**
 * 공개 데모 API용 요청 횟수 제한(IP Rate Limit) + 다중 서버 인스턴스 공유 Live LLM 요청량/비용 보호 장치
 * - 프로덕션/서버리스(Vercel 등) 다중 인스턴스 환경에서는 Upstash Redis REST API를 통해
 *   인스턴스 간 공유 카운터로 요청량과 일일 비용을 통제합니다.
 * - 공유 저장소가 미설정된 프로덕션 환경에서는 Live LLM 활성화 시 비용 폭주 방지를 위해 자동 차단합니다.
 */
interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

let globalDailyState = {
  utcDay: new Date().toISOString().slice(0, 10),
  requests: 0,
  estimatedCostUsd: 0,
};

function syncDailyWindow() {
  const today = new Date().toISOString().slice(0, 10);
  if (globalDailyState.utcDay !== today) {
    globalDailyState = { utcDay: today, requests: 0, estimatedCostUsd: 0 };
  }
}

export function isDistributedStoreConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  );
}

async function redisCommand(
  command: (string | number)[]
): Promise<{ result: unknown } | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(command),
    });
    if (!res.ok) return null;
    return (await res.json()) as { result: unknown };
  } catch {
    return null;
  }
}

/**
 * IP 기반 분당 요청 제한 (Redis 설정 시 다중 인스턴스 공유, 미설정 시 로컬 인메모리)
 */
export async function checkRateLimitShared(
  identifier: string,
  maxPerMinute = Number(process.env.RATE_LIMIT_MAX_REQUESTS_PER_MINUTE || 30)
): Promise<{ allowed: boolean; remaining: number; resetInSec: number; scope: "distributed-redis" | "in-memory" }> {
  if (isDistributedStoreConfigured()) {
    const minuteBucket = Math.floor(Date.now() / 60000);
    const key = `adpilot:rl:${identifier}:${minuteBucket}`;
    const inc = await redisCommand(["INCR", key]);
    if (inc && typeof inc.result === "number") {
      if (inc.result === 1) {
        await redisCommand(["EXPIRE", key, 70]);
      }
      const allowed = inc.result <= maxPerMinute;
      return {
        allowed,
        remaining: Math.max(0, maxPerMinute - inc.result),
        resetInSec: 60 - (Math.floor(Date.now() / 1000) % 60),
        scope: "distributed-redis",
      };
    }
  }
  const local = checkRateLimit(identifier, maxPerMinute);
  return { ...local, scope: "in-memory" };
}

export function checkRateLimit(
  identifier: string,
  maxPerMinute = Number(process.env.RATE_LIMIT_MAX_REQUESTS_PER_MINUTE || 30)
): { allowed: boolean; remaining: number; resetInSec: number } {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const existing = buckets.get(identifier);

  if (!existing || now > existing.resetAt) {
    buckets.set(identifier, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, maxPerMinute - 1),
      resetInSec: 60,
    };
  }

  if (existing.count >= maxPerMinute) {
    return {
      allowed: false,
      remaining: 0,
      resetInSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxPerMinute - existing.count),
    resetInSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

/**
 * 다중 서버 인스턴스 공유 일일 Live LLM 요청량 및 비용 상한 검증
 */
export async function checkGlobalLlmQuotaShared(): Promise<{
  allowed: boolean;
  reason?: string;
  scope: "distributed-redis" | "in-memory" | "blocked-no-shared-store";
  dailyRequestsUsed: number;
  dailyRequestsLimit: number;
  dailyCostUsdUsed: number;
  dailyCostUsdLimit: number;
}> {
  const dailyRequestsLimit = Number(process.env.GLOBAL_DAILY_LLM_LIMIT || 100);
  const dailyCostUsdLimit = Number(
    process.env.GLOBAL_DAILY_MAX_COST_USD || 0.5
  );
  const today = new Date().toISOString().slice(0, 10);

  if (isDistributedStoreConfigured()) {
    const reqKey = `adpilot:llm:req:${today}`;
    const costKey = `adpilot:llm:cost:${today}`;
    const [reqRes, costRes] = await Promise.all([
      redisCommand(["GET", reqKey]),
      redisCommand(["GET", costKey]),
    ]);
    const usedReq = Number(reqRes?.result ?? 0) || 0;
    const usedCost = Number(costRes?.result ?? 0) || 0;

    if (usedReq >= dailyRequestsLimit) {
      return {
        allowed: false,
        reason: `공유 일일 Live LLM 요청 한도(${dailyRequestsLimit}회) 도달로 결정론적 데모 모드로 안전 전환되었습니다.`,
        scope: "distributed-redis",
        dailyRequestsUsed: usedReq,
        dailyRequestsLimit,
        dailyCostUsdUsed: Math.round(usedCost * 10000) / 10000,
        dailyCostUsdLimit,
      };
    }
    if (usedCost >= dailyCostUsdLimit) {
      return {
        allowed: false,
        reason: `공유 일일 Live LLM 비용 상한($${dailyCostUsdLimit}) 도달로 결정론적 데모 모드로 안전 전환되었습니다.`,
        scope: "distributed-redis",
        dailyRequestsUsed: usedReq,
        dailyRequestsLimit,
        dailyCostUsdUsed: Math.round(usedCost * 10000) / 10000,
        dailyCostUsdLimit,
      };
    }
    return {
      allowed: true,
      scope: "distributed-redis",
      dailyRequestsUsed: usedReq,
      dailyRequestsLimit,
      dailyCostUsdUsed: Math.round(usedCost * 10000) / 10000,
      dailyCostUsdLimit,
    };
  }

  // 프로덕션/Vercel 다중 인스턴스 환경에서는 공유 저장소 없이 Live LLM 과금 노출 차단
  const isProdMultiInstance =
    process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
  const allowInMemoryOverride = process.env.ALLOW_INMEMORY_LIVE_LLM === "true";
  if (isProdMultiInstance && !allowInMemoryOverride) {
    return {
      allowed: false,
      reason:
        "다중 인스턴스 공유 저장소(UPSTASH_REDIS_REST_URL/TOKEN)가 미설정되어 Live LLM을 차단하고 결정론적 데모 모드로 실행합니다.",
      scope: "blocked-no-shared-store",
      dailyRequestsUsed: 0,
      dailyRequestsLimit,
      dailyCostUsdUsed: 0,
      dailyCostUsdLimit,
    };
  }

  // 로컬 단일 프로세스 개발 환경 fallback
  syncDailyWindow();
  if (globalDailyState.requests >= dailyRequestsLimit) {
    return {
      allowed: false,
      reason: `일일 Live LLM 요청 한도(${dailyRequestsLimit}회) 도달로 데모 모드로 전환되었습니다.`,
      scope: "in-memory",
      dailyRequestsUsed: globalDailyState.requests,
      dailyRequestsLimit,
      dailyCostUsdUsed: Math.round(globalDailyState.estimatedCostUsd * 10000) / 10000,
      dailyCostUsdLimit,
    };
  }
  if (globalDailyState.estimatedCostUsd >= dailyCostUsdLimit) {
    return {
      allowed: false,
      reason: `일일 Live LLM 비용 상한($${dailyCostUsdLimit}) 도달로 데모 모드로 전환되었습니다.`,
      scope: "in-memory",
      dailyRequestsUsed: globalDailyState.requests,
      dailyRequestsLimit,
      dailyCostUsdUsed: Math.round(globalDailyState.estimatedCostUsd * 10000) / 10000,
      dailyCostUsdLimit,
    };
  }
  return {
    allowed: true,
    scope: "in-memory",
    dailyRequestsUsed: globalDailyState.requests,
    dailyRequestsLimit,
    dailyCostUsdUsed: Math.round(globalDailyState.estimatedCostUsd * 10000) / 10000,
    dailyCostUsdLimit,
  };
}

export async function recordGlobalLlmUsageShared(estimatedCostUsd = 0.002) {
  const today = new Date().toISOString().slice(0, 10);
  if (isDistributedStoreConfigured()) {
    const reqKey = `adpilot:llm:req:${today}`;
    const costKey = `adpilot:llm:cost:${today}`;
    const [r1] = await Promise.all([
      redisCommand(["INCR", reqKey]),
      redisCommand(["INCRBYFLOAT", costKey, Math.max(0, estimatedCostUsd)]),
    ]);
    if (r1 && r1.result === 1) {
      await Promise.all([
        redisCommand(["EXPIRE", reqKey, 90000]),
        redisCommand(["EXPIRE", costKey, 90000]),
      ]);
    }
    return;
  }
  syncDailyWindow();
  globalDailyState.requests += 1;
  globalDailyState.estimatedCostUsd += Math.max(0, estimatedCostUsd);
}
