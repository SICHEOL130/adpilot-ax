"use client";

import React, { useState } from "react";
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Film,
  Image as ImageIcon,
  Loader2,
} from "lucide-react";
import {
  AdChannel,
  CreativeGenerationResult,
  CreativeInput,
} from "@/lib/types";
import { ALL_CHANNELS } from "@/context/AdPilotContext";
import { getChannelColor } from "@/lib/chart-theme";

export function CreativeStudioView() {
  const [form, setForm] = useState<CreativeInput>({
    productName: "루미에르 베리어 크림 50ml",
    productDescription:
      "세라마이드 5종 복합 성분으로 건조하고 민감한 겨울 피부를 48시간 촉촉하게 보호하는 저자극 장벽 크림",
    price: 49000,
    discountPrice: 41000,
    targetAudience: "25-39세 민감·건성 피부 직장인",
    objective: "Conversion",
    tone: "신뢰/전문",
    brandGuideKeywords: ["저자극", "장벽케어"],
    forbiddenWords: ["완치", "100%", "무조건", "기적의"],
    channels: ALL_CHANNELS,
  });

  const [guideText, setGuideText] = useState("저자극, 장벽케어");
  const [forbiddenText, setForbiddenText] = useState("완치, 100%, 무조건, 기적의");
  const [result, setResult] = useState<CreativeGenerationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const toggleChannel = (ch: AdChannel) => {
    setForm((prev) => {
      if (prev.channels.includes(ch)) {
        if (prev.channels.length === 1) return prev;
        return { ...prev, channels: prev.channels.filter((c) => c !== ch) };
      }
      return { ...prev, channels: [...prev.channels, ch] };
    });
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const payload: CreativeInput = {
        ...form,
        brandGuideKeywords: guideText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        forbiddenWords: forbiddenText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      };
      const res = await fetch("/api/creative", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "생성 실패");
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* 좌측 입력 폼 */}
      <form
        onSubmit={handleGenerate}
        className="xl:col-span-4 ax-card p-5 space-y-3.5 h-fit"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            광고 소재 브리프 입력
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            매체별 규격 준수 카피, A/B 테스트 변형, 이미지/영상 기획안 및 자동 검수를 한 번에 생성합니다.
          </p>
        </div>

        <div className="space-y-2.5 text-xs">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">상품명 *</span>
            <input
              required
              value={form.productName}
              onChange={(e) =>
                setForm({ ...form, productName: e.target.value })
              }
              className="w-full border border-slate-300 rounded-md px-2.5 py-2"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-slate-700">상품 핵심 설명 *</span>
            <textarea
              required
              rows={3}
              value={form.productDescription}
              onChange={(e) =>
                setForm({ ...form, productDescription: e.target.value })
              }
              className="w-full border border-slate-300 rounded-md px-2.5 py-2"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">정가 (원) *</span>
              <input
                required
                type="number"
                value={form.price}
                onChange={(e) =>
                  setForm({ ...form, price: Number(e.target.value) })
                }
                className="w-full border border-slate-300 rounded-md px-2.5 py-2 tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">혜택/할인가 (선택)</span>
              <input
                type="number"
                value={form.discountPrice ?? ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    discountPrice: e.target.value
                      ? Number(e.target.value)
                      : undefined,
                  })
                }
                className="w-full border border-slate-300 rounded-md px-2.5 py-2 tabular-nums"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-medium text-slate-700">타겟 고객</span>
            <input
              value={form.targetAudience}
              onChange={(e) =>
                setForm({ ...form, targetAudience: e.target.value })
              }
              className="w-full border border-slate-300 rounded-md px-2.5 py-2"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">광고 목적</span>
              <select
                value={form.objective}
                onChange={(e) =>
                  setForm({
                    ...form,
                    objective: e.target.value as CreativeInput["objective"],
                  })
                }
                className="w-full border border-slate-300 rounded-md px-2 py-2 bg-white"
              >
                <option value="Conversion">전환 (Conversion)</option>
                <option value="Traffic">트래픽 (Traffic)</option>
                <option value="Awareness">인지도 (Awareness)</option>
                <option value="Retargeting">리타겟팅 (Retargeting)</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">브랜드 톤앤매너</span>
              <select
                value={form.tone}
                onChange={(e) =>
                  setForm({
                    ...form,
                    tone: e.target.value as CreativeInput["tone"],
                  })
                }
                className="w-full border border-slate-300 rounded-md px-2 py-2 bg-white"
              >
                <option>신뢰/전문</option>
                <option>트렌디/감성</option>
                <option>직관/혜택 강조</option>
                <option>미니멀/프리미엄</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-medium text-slate-700">
              브랜드 가이드 핵심 키워드 (쉼표 구분)
            </span>
            <input
              value={guideText}
              onChange={(e) => setGuideText(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-2.5 py-2"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-slate-700">
              금칙어 목록 (쉼표 구분)
            </span>
            <input
              value={forbiddenText}
              onChange={(e) => setForbiddenText(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-2.5 py-2"
            />
          </label>

          <div className="space-y-1.5">
            <span className="font-medium text-slate-700 block">
              대상 매체 규격 적용
            </span>
            <div className="flex flex-wrap gap-1.5">
              {ALL_CHANNELS.map((ch) => (
                <button
                  type="button"
                  key={ch}
                  onClick={() => toggleChannel(ch)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] text-xs font-medium border transition-colors ${
                    form.channels.includes(ch)
                      ? "bg-[#121716] text-white border-[#121716]"
                      : "bg-white text-[#737e7b] border-[#dee3e2] hover:bg-[#f6f8f7]"
                  }`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-sm"
                    style={{ backgroundColor: getChannelColor(ch) }}
                  />
                  {ch}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div className="p-2.5 rounded-[5px] bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="sharp-btn-primary w-full justify-center !py-2.5"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin text-[#bef759]" />
          ) : (
            <Sparkles className="w-4 h-4 text-[#bef759]" />
          )}
          소재 패키지 생성 및 자동 검수 실행
        </button>
      </form>

      {/* 우측 결과 영역 */}
      <div className="xl:col-span-8 space-y-4">
        {!result ? (
          <div className="ax-card p-12 text-center space-y-2">
            <Sparkles className="w-8 h-8 text-[#007e60] mx-auto" />
            <div className="text-sm font-semibold text-[#121716]">
              좌측 브리프를 확인하고 생성 버튼을 클릭하세요
            </div>
            <p className="text-xs text-[#737e7b] max-w-md mx-auto">
              Google · Meta · Naver · Kakao 매체별 글자수 규격에 맞춘 카피, A/B 테스트 변형,
              이미지 프롬프트, 15초 영상 스토리보드 및 자동 금칙어/가격 검수 결과가 즉시 출력됩니다.
            </p>
          </div>
        ) : (
          <>
            {/* 자동 컴플라이언스 검수 결과 */}
            <div className="ax-card p-4 space-y-3 ax-panel-open">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#121716]">
                    생성 소재 자동 컴플라이언스 검수
                  </h3>
                  <span className="sharp-badge-lime">
                    {result.mode === "ai" ? "AI 모드" : "규칙 기반 데모 생성"}
                  </span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-[5px] text-xs font-semibold ${
                    result.overallStatus === "pass"
                      ? "bg-[#eef7f4] text-[#007e60] border border-[#b7ded2]"
                      : result.overallStatus === "warning"
                        ? "bg-amber-50 text-amber-800 border border-amber-200"
                        : "bg-red-50 text-red-700 border border-red-200"
                  }`}
                >
                  종합: {result.overallStatus.toUpperCase()}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {result.complianceChecks.map((chk, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-[5px] border border-[#dee3e2] bg-[#f8faf9] flex items-start gap-2 text-xs"
                  >
                    {chk.status === "pass" ? (
                      <CheckCircle2 className="w-4 h-4 text-[#007e60] shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          chk.status === "error"
                            ? "text-[#d94126]"
                            : "text-amber-600"
                        }`}
                      />
                    )}
                    <div>
                      <div className="font-semibold text-[#121716]">
                        {chk.category}{" "}
                        {chk.channel && (
                          <span className="text-[#737e7b] font-normal">
                            ({chk.channel})
                          </span>
                        )}
                      </div>
                      <div className="text-[#45504d] mt-0.5">{chk.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 매체별 규격 적용 문구 */}
            <div className="ax-card p-4 space-y-3">
              <h3 className="text-sm font-semibold text-[#121716]">
                매체별 규격 최적화 광고 문구
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {result.channelCopies.map((copy) => (
                  <div
                    key={copy.channel}
                    className="p-3.5 rounded-[6px] border border-[#dee3e2] bg-[#f8faf9] space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#121716] inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-sm"
                          style={{ backgroundColor: getChannelColor(copy.channel) }}
                        />
                        {copy.channel}
                      </span>
                      <button
                        onClick={() =>
                          copyText(
                            copy.channel,
                            `${copy.headlines.join("\n")}\n\n${copy.descriptions.join("\n")}\nCTA: ${copy.cta}`
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#007e60] hover:underline"
                      >
                        {copiedKey === copy.channel ? (
                          <>
                            <Check className="w-3 h-3" /> 복사됨
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" /> 복사
                          </>
                        )}
                      </button>
                    </div>
                    <div className="text-[10.5px] text-[#737e7b]">
                      {copy.specLimits.referenceNote}
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-[#45504d]">
                        제목 (Headlines)
                      </div>
                      {copy.headlines.map((h, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between bg-white px-2 py-1 rounded-[4px] border border-[#dee3e2]"
                        >
                          <span className="font-medium text-[#121716]">{h}</span>
                          <span className="text-[10px] text-[#737e7b] tabular-nums ml-2 shrink-0">
                            {h.length}/{copy.specLimits.headlineMaxChars}자
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-[#45504d]">
                        본문 (Descriptions)
                      </div>
                      {copy.descriptions.map((d, i) => (
                        <div
                          key={i}
                          className="bg-white px-2 py-1.5 rounded-[4px] border border-[#dee3e2] text-[#45504d]"
                        >
                          {d}{" "}
                          <span className="text-[10px] text-[#737e7b] tabular-nums">
                            ({d.length}/{copy.specLimits.descriptionMaxChars}자)
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="text-[11px] text-[#007e60] font-semibold">
                      CTA: {copy.cta}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* A/B 테스트 변형 3안 */}
            <div className="ax-card p-4 space-y-3">
              <h3 className="text-sm font-semibold text-[#121716]">
                A/B 테스트용 소재 변형 3종
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {result.abTestVariants.map((v) => (
                  <div
                    key={v.variant}
                    className="p-3 rounded-[6px] border border-[#dee3e2] bg-[#fcfdfd] space-y-1.5"
                  >
                    <div className="font-bold text-[#007e60]">{v.variant}</div>
                    <div className="font-semibold text-[#121716]">
                      {v.headline}
                    </div>
                    <p className="text-[#45504d] leading-relaxed">{v.body}</p>
                    <div className="text-[11px] font-medium text-[#121716]">
                      CTA: {v.cta}
                    </div>
                    <div className="pt-1.5 border-t border-[#e8eceb] text-[11px] text-[#737e7b]">
                      가설: {v.hypothesis}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 이미지 프롬프트 + 영상 스토리보드 */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="ax-card p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[#121716]">
                  <ImageIcon className="w-4 h-4 text-[#007e60]" />
                  생성형 AI 이미지 프롬프트
                </div>
                {result.imagePrompts.map((ip, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2] text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#121716]">
                        {ip.concept}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded-[4px] bg-white border border-[#dee3e2] text-[#45504d] font-mono">
                        {ip.aspectRatio}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-[#121716] bg-white p-2 rounded-[4px] border border-[#dee3e2]">
                      {ip.promptEn}
                    </p>
                    <p className="text-[11px] text-[#737e7b]">{ip.promptKo}</p>
                  </div>
                ))}
              </div>

              <div className="ax-card p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[#121716]">
                  <Film className="w-4 h-4 text-[#007e60]" />
                  15초 숏폼 영상 광고 스토리보드
                </div>
                <div className="space-y-2 text-xs">
                  {result.videoStoryboard.map((sc) => (
                    <div
                      key={sc.scene}
                      className="p-2.5 rounded-[6px] bg-[#f8faf9] border border-[#dee3e2] space-y-1"
                    >
                      <div className="flex items-center justify-between font-semibold text-[#121716]">
                        <span>{sc.scene}</span>
                        <span className="text-[10px] text-[#007e60] font-mono">
                          {sc.durationSec}
                        </span>
                      </div>
                      <div className="text-[#45504d]">화면: {sc.visual}</div>
                      <div className="text-[#121716] font-medium">
                        자막: &ldquo;{sc.caption}&rdquo;
                      </div>
                      <div className="text-[#737e7b] text-[11px]">
                        내레이션: {sc.voiceover}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
