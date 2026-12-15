import { NextRequest, NextResponse } from "next/server";
import { generateCreativePackageDeterministic } from "@/lib/creative-engine";
import { checkRateLimit } from "@/lib/rate-limit";
import { CreativeInput } from "@/lib/types";

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local-demo";
  const rate = checkRateLimit(`creative:${ip}`);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `요청 한도를 초과했습니다. ${rate.resetInSec}초 후 다시 시도해 주세요.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as Partial<CreativeInput>;
    if (!body.productName || !body.productDescription || !body.price) {
      return NextResponse.json(
        { error: "상품명, 상품 설명, 가격은 필수 입력 항목입니다." },
        { status: 400 }
      );
    }

    const input: CreativeInput = {
      productName: String(body.productName).slice(0, 80),
      productDescription: String(body.productDescription).slice(0, 300),
      price: Math.max(0, Number(body.price) || 0),
      discountPrice: body.discountPrice
        ? Math.max(0, Number(body.discountPrice))
        : undefined,
      targetAudience: String(body.targetAudience || "25-39세 핵심 타겟").slice(
        0,
        80
      ),
      objective: body.objective || "Conversion",
      tone: body.tone || "신뢰/전문",
      brandGuideKeywords: Array.isArray(body.brandGuideKeywords)
        ? body.brandGuideKeywords.slice(0, 10)
        : [],
      forbiddenWords: Array.isArray(body.forbiddenWords)
        ? body.forbiddenWords.slice(0, 20)
        : [],
      channels:
        Array.isArray(body.channels) && body.channels.length > 0
          ? body.channels
          : ["Google Ads", "Meta Ads", "Naver Search", "Kakao Moment"],
    };

    const result = generateCreativePackageDeterministic(input);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "소재 생성 처리 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
