import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AdPilot AX — 머신러닝·AI 에이전트 기반 디지털 광고 운영 자동화",
  description:
    "비즈니스 애널리틱스 전공 연계 개인 연구 프로젝트: 이상 탐지, 성과 예측, 수리적 예산 최적화, 통계적 A/B 검정 및 AI 운영 에이전트 통합 시스템",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
