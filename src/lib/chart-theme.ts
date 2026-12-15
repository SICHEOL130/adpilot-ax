import { AdChannel } from "./types";

/**
 * AdPilot AX Sharp Design System — 공용 차트 & 시맨틱 컬러 토큰
 * 광고 매체별 고유 색상을 고정하여 순위·필터가 바뀌어도 매체 색상이 변하지 않도록 보장합니다.
 */
export const CHANNEL_COLORS: Record<AdChannel, string> = {
  "Google Ads": "#007E60", // Sharp Deep Emerald
  "Meta Ads": "#1C2826", // Sharp Deep Pine
  "Naver Search": "#7CB518", // Sharp Chart Lime
  "Kakao Moment": "#D98A1C", // Sharp Warm Amber
};

export function getChannelColor(channel: string): string {
  return CHANNEL_COLORS[channel as AdChannel] ?? "#64706D";
}

export const SHARP_PALETTE = {
  sidebar: "#121716",
  canvas: "#FFFFFF",
  surfaceSubtle: "#F5F7F6",
  brandLime: "#BEF759",
  dataPrimary: "#007E60",
  dataPrimaryHover: "#00654D",
  dataSoft: "#ECF6F3",
  border: "#DEE3E2",
  borderStrong: "#C8D0CE",
  textPrimary: "#121716",
  textSecondary: "#525D5A",
  textMuted: "#737E7B",
  normal: "#007E60",
  anomaly: "#D94126",
  warning: "#C97A12",
  baseline: "#B8C4C1",
  secondarySeries: "#3A4E4A",
} as const;

export const CHART_GRID_PROPS = {
  vertical: false,
  stroke: "#E6EBEA",
  strokeDasharray: "3 3",
} as const;

export const CHART_AXIS_PROPS = {
  tickLine: false,
  axisLine: false,
  tick: { fontSize: 11, fill: "#697471" },
} as const;

export const CHART_TOOLTIP_STYLE = {
  fontSize: 12,
  borderRadius: 6,
  borderColor: "#DEE3E2",
  backgroundColor: "#FFFFFF",
  color: "#121716",
  boxShadow: "0 4px 12px rgba(18, 23, 22, 0.06)",
} as const;
