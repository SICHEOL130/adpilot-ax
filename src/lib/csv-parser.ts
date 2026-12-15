import * as XLSX from "xlsx";
import { AdChannel, DailyAdRecord } from "./types";
import { isValidCalendarDate } from "./metrics";

const CHANNEL_ALIASES: Record<string, AdChannel> = {
  "google ads": "Google Ads",
  google: "Google Ads",
  구글: "Google Ads",
  "meta ads": "Meta Ads",
  meta: "Meta Ads",
  facebook: "Meta Ads",
  instagram: "Meta Ads",
  페이스북: "Meta Ads",
  인스타그램: "Meta Ads",
  메타: "Meta Ads",
  "naver search": "Naver Search",
  naver: "Naver Search",
  네이버: "Naver Search",
  "kakao moment": "Kakao Moment",
  kakao: "Kakao Moment",
  카카오: "Kakao Moment",
};

function normalizeChannel(raw: string): {
  channel: AdChannel;
  subChannelLabel?: DailyAdRecord["subChannel"];
} | null {
  const key = String(raw || "")
    .trim()
    .toLowerCase();
  if (key === "instagram" || key === "인스타그램") {
    return { channel: "Meta Ads", subChannelLabel: "Instagram" };
  }
  if (key === "facebook" || key === "페이스북") {
    return { channel: "Meta Ads", subChannelLabel: "Facebook" };
  }
  const channel = Object.hasOwn(CHANNEL_ALIASES, key) ? CHANNEL_ALIASES[key] : undefined;
  return channel ? { channel } : null;
}

/** Missing fields keep the documented defaults; malformed supplied values never become zero. */
function toNumber(value: unknown, fallback: number, label: string, kind: "money" | "count" | "decimal" | "percent"): number {
  if (value === undefined || value === null || value === "") return fallback;
  let parsed: number;
  if (typeof value === "number") {
    parsed = value;
  } else if (typeof value === "string") {
    let text = value.trim();
    if (kind === "money") text = text.replace(/^₩\s*/, "").replace(/\s*원$/, "");
    if (kind === "percent") text = text.replace(/\s*%$/, "");
    // Allow a decimal or correctly grouped thousands; reject partial parses, units and invalid grouping.
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) {
      throw new Error(`${label}: 숫자 형식이 올바르지 않습니다 ('${value}').`);
    }
    parsed = Number(text.replace(/,/g, ""));
  } else {
    throw new Error(`${label}: 숫자 형식이 올바르지 않습니다.`);
  }
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > Number.MAX_SAFE_INTEGER || (kind === "count" && !Number.isSafeInteger(parsed))) {
    throw new Error(`${label}: 0 이상의 유효한 ${kind === "count" ? "정수" : "숫자"}를 입력해 주세요.`);
  }
  return parsed;
}

function normalizeDate(value: unknown): string | null {
  if (typeof value === "number") {
    // Excel serial date
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed && isValidCalendarDate(parsed.y, parsed.m, parsed.d)) {
      return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
    }
    return null;
  }
  const str = String(value ?? "").trim();
  const match = str.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (!isValidCalendarDate(y, m, d)) {
      return null;
    }
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  return null;
}

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB
export const MAX_UPLOAD_ROWS = 20000;
export const ALLOWED_EXTENSIONS = [".csv", ".xlsx", ".xls"];

export interface ParsedUploadResult {
  records: DailyAdRecord[];
  warnings: string[];
  rowCount: number;
  skippedRows: number;
}

/**
 * CSV 또는 Excel(.xlsx/.xls) ArrayBuffer를 DailyAdRecord 배열로 파싱합니다.
 * 공개 데모 안전성을 위해 파일 크기(≤5MB), 확장자, 최대 행 수(≤20,000행), 필수 컬럼을 검증합니다.
 */
export function parseAdDataFile(
  buffer: ArrayBuffer,
  fileName: string
): ParsedUploadResult {
  const lowerName = fileName.trim().toLowerCase();
  if (!ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
    throw new Error(
      `지원하지 않는 파일 형식입니다(${fileName}). CSV, XLSX, XLS 파일만 업로드할 수 있습니다.`
    );
  }
  if (buffer.byteLength === 0) {
    throw new Error("업로드된 파일이 비어 있습니다.");
  }
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error(
      `파일 크기(${(buffer.byteLength / (1024 * 1024)).toFixed(1)}MB)가 허용 한도(5MB)를 초과했습니다.`
    );
  }

  let workbook: XLSX.WorkBook;
  if (lowerName.endsWith(".csv")) {
    const bytes = new Uint8Array(buffer);
    let csvText: string;
    try {
      csvText = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      try {
        csvText = new TextDecoder("euc-kr").decode(bytes);
      } catch {
        csvText = new TextDecoder("utf-8").decode(bytes);
      }
    }
    // UTF-8 BOM 제거 후 string 모드로 파싱하여 BOM 없는 UTF-8 한글 깨짐 방지
    csvText = csvText.replace(/^\uFEFF/, "");
    workbook = XLSX.read(csvText, { type: "string", raw: true });
  } else {
    workbook = XLSX.read(buffer, { type: "array" });
  }
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error("업로드된 파일에 시트가 존재하지 않습니다.");
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
  });

  if (rawRows.length === 0) {
    throw new Error(`파일(${fileName})에 유효한 데이터 행이 없습니다.`);
  }
  if (rawRows.length > MAX_UPLOAD_ROWS) {
    throw new Error(
      `데이터 행 수(${rawRows.length.toLocaleString()}행)가 공개 데모 허용 한도(${MAX_UPLOAD_ROWS.toLocaleString()}행)를 초과했습니다.`
    );
  }

  const headerKeys = Object.keys(rawRows[0] ?? {}).map((k) =>
    k.trim().toLowerCase()
  );
  const hasDateCol = headerKeys.some((k) =>
    ["date", "일자", "날짜", "day"].includes(k)
  );
  const hasSpendOrImpCol = headerKeys.some((k) =>
    ["spend", "cost", "광고비", "지출", "impressions", "노출", "노출수"].includes(
      k
    )
  );
  const hasChannelCol = headerKeys.some((k) => ["channel", "매체", "platform", "media"].includes(k));
  if (!hasDateCol || !hasChannelCol || !hasSpendOrImpCol) {
    throw new Error(
      "필수 컬럼(date/일자, channel/매체 및 spend/광고비 또는 impressions/노출)이 누락되었습니다. 샘플 CSV 양식을 확인해 주세요."
    );
  }

  return parseAdDataRows(rawRows, fileName);
}

/** 시트에서 읽은 행 검증 및 정규화 (파일 디코딩과 분리). */
export function parseAdDataRows(rawRows: Record<string, unknown>[], fileName: string): ParsedUploadResult {
  const records: DailyAdRecord[] = [];
  const warnings: string[] = [];
  let skippedRows = 0;

  rawRows.forEach((row, idx) => {
    // 다양한 영문/한글 헤더 지원
    const getField = (keys: string[]): unknown => {
      for (const k of keys) {
        if (row[k] !== undefined && row[k] !== "") return row[k];
        const lowerMatch = Object.keys(row).find(
          (rk) => rk.trim().toLowerCase() === k.toLowerCase()
        );
        if (lowerMatch && row[lowerMatch] !== "") return row[lowerMatch];
      }
      return undefined;
    };

    const dateRaw = getField(["date", "일자", "날짜", "day"]);
    const campaignNameRaw = getField([
      "campaignName",
      "campaign_name",
      "campaign",
      "캠페인명",
      "캠페인",
    ]);

    if (!dateRaw && !campaignNameRaw) {
      skippedRows++;
      return;
    }

    const date = normalizeDate(dateRaw);
    if (!date) {
      skippedRows++;
      warnings.push(
        `${idx + 2}행: 존재하지 않거나 잘못된 날짜('${String(dateRaw ?? "")}')가 감지되어 제외되었습니다.`
      );
      return;
    }
    const rawChannel = String(getField(["channel", "매체", "platform", "media"]) ?? "");
    const normalized = normalizeChannel(rawChannel);
    if (!normalized) {
      skippedRows++;
      warnings.push(`${idx + 2}행: 지원하지 않거나 누락된 광고 매체('${rawChannel}')로 제외되었습니다.`);
      return;
    }
    const { channel } = normalized;
    const rawSubChannel = getField(["sub_channel", "subChannel", "placement", "세부매체", "광고지면"]);
    const explicitSub = rawSubChannel === undefined ? undefined : normalizeChannel(String(rawSubChannel))?.subChannelLabel;
    if (rawSubChannel !== undefined && (!explicitSub || channel !== "Meta Ads" || (normalized.subChannelLabel && normalized.subChannelLabel !== explicitSub))) {
      skippedRows++;
      warnings.push(`${idx + 2}행: 세부 매체('${String(rawSubChannel)}')가 상위 매체와 일치하지 않거나 지원되지 않아 제외되었습니다.`);
      return;
    }
    const subChannelLabel = explicitSub ?? normalized.subChannelLabel;
    const campaignName = String(
      campaignNameRaw ?? `Uploaded_Campaign_${idx + 1}`
    ).trim();
    const campaignId = String(
      getField(["campaignId", "campaign_id", "캠페인ID"]) ??
        `UP-${channel.slice(0, 2).toUpperCase()}-${encodeURIComponent(campaignName)}`
    );
    const rawAdGroup = getField(["adGroup", "ad_group", "광고그룹"]);
    const adGroup = String(
      rawAdGroup ?? (subChannelLabel ? `${subChannelLabel}_배치` : "기본 광고그룹")
    );
    const creativeId = String(
      getField(["creativeId", "creative_id", "소재ID"]) ??
        `CR-${campaignId}-${idx % 3}`
    );
    const creativeName = String(
      getField(["creativeName", "creative_name", "소재명", "소재"]) ??
        `${campaignName}_소재`
    );
    const rawFormat = String(
      getField(["creativeFormat", "creative_format", "소재형식"]) ?? "Image"
    );
    const creativeFormat: DailyAdRecord["creativeFormat"] =
      rawFormat === "Video" ||
      rawFormat === "Carousel" ||
      rawFormat === "Search Text"
        ? rawFormat
        : "Image";

    let spend: number, dailyBudget: number, impressions: number, clicks: number,
      conversions: number, revenue: number, ga4Conversions: number, ga4Revenue: number,
      targetRoas: number, targetCpa: number;
    let ga4ConversionsSource: "measured" | "fallback" = "fallback";
    let ga4RevenueSource: "measured" | "fallback" = "fallback";
    const parseGa4SourceTag = (raw: unknown): "measured" | "fallback" | undefined => {
      if (raw === undefined || raw === null || raw === "") return undefined;
      const v = String(raw).trim().toLowerCase();
      if (v === "measured" || v === "실측" || v === "실제측정") return "measured";
      if (v === "fallback" || v === "대체" || v === "대체값" || v === "미측정") return "fallback";
      return undefined;
    };
    try {
      spend = toNumber(getField(["spend", "cost", "광고비", "지출"]), 0, "광고비", "money");
      dailyBudget = toNumber(getField(["dailyBudget", "daily_budget", "일예산", "예산"]), Math.round(spend * 1.1), "일예산", "money");
      impressions = toNumber(getField(["impressions", "노출", "노출수"]), 0, "노출수", "count");
      clicks = toNumber(getField(["clicks", "클릭", "클릭수"]), 0, "클릭수", "count");
      // Attribution can yield fractional or multiple conversions per click. Preserve those values;
      // the binomial A/B test separately rejects incompatible counts.
      conversions = toNumber(getField(["conversions", "전환", "전환수"]), 0, "전환수", "decimal");
      revenue = toNumber(getField(["revenue", "매출", "전환매출"]), 0, "매출", "money");
      const rawGa4Conv = getField(["ga4Conversions", "ga4_conversions", "GA4전환"]);
      const rawGa4Rev = getField(["ga4Revenue", "ga4_revenue", "GA4매출"]);
      const explicitConvSrc = parseGa4SourceTag(
        getField(["ga4ConversionsSource", "ga4_conversions_source", "GA4전환출처"])
      );
      const explicitRevSrc = parseGa4SourceTag(
        getField(["ga4RevenueSource", "ga4_revenue_source", "GA4매출출처"])
      );
      // 값이 비어 있으면 무조건 fallback; 값이 있더라도 명시적 출처가 fallback이면 fallback 유지(왕복 정합성 보장)
      ga4ConversionsSource =
        rawGa4Conv === undefined || explicitConvSrc === "fallback"
          ? "fallback"
          : "measured";
      ga4RevenueSource =
        rawGa4Rev === undefined || explicitRevSrc === "fallback"
          ? "fallback"
          : "measured";

      ga4Conversions =
        ga4ConversionsSource === "measured"
          ? toNumber(rawGa4Conv, conversions, "GA4 전환수", "decimal")
          : conversions;
      ga4Revenue =
        ga4RevenueSource === "measured"
          ? toNumber(rawGa4Rev, revenue, "GA4 매출", "money")
          : revenue;
      targetRoas = toNumber(getField(["targetRoas", "target_roas", "목표ROAS"]), 350, "목표 ROAS", "percent");
      targetCpa = toNumber(getField(["targetCpa", "target_cpa", "목표CPA"]), 22000, "목표 CPA", "money");
      if (clicks > impressions) throw new Error("클릭수가 노출수를 초과합니다. 클릭수가 있는 행에는 유효한 노출수가 필요합니다.");
      if (targetRoas <= 0 || targetCpa <= 0) throw new Error("목표 ROAS와 목표 CPA는 0보다 커야 합니다.");
    } catch (error) {
      skippedRows++;
      warnings.push(`${idx + 2}행: ${error instanceof Error ? error.message : "지표 입력 오류"} 해당 행을 제외했습니다.`);
      return;
    }

    const ga4Source: DailyAdRecord["ga4Source"] =
      ga4ConversionsSource === "measured" && ga4RevenueSource === "measured"
        ? "measured"
        : "fallback";

    records.push({
      id: `upload_${idx}_${date}_${campaignId}`,
      date,
      channel,
      ...(subChannelLabel ? { subChannel: subChannelLabel } : {}),
      campaignId,
      campaignName,
      adGroup,
      creativeId,
      creativeName,
      creativeFormat,
      dailyBudget,
      spend,
      impressions,
      clicks,
      conversions,
      revenue,
      ga4Conversions,
      ga4Revenue,
      ga4ConversionsSource,
      ga4RevenueSource,
      ga4Source,
      targetRoas,
      targetCpa,
    });
  });

  if (records.length === 0) {
    throw new Error(
      `유효한 광고 데이터 행을 파싱하지 못했습니다. 샘플 CSV 양식을 확인해 주세요.${warnings.length ? " " + warnings.slice(0, 3).join(" / ") : ""}`
    );
  }

  return {
    records,
    warnings,
    rowCount: records.length,
    skippedRows,
  };
}

/**
 * DailyAdRecord 배열을 CSV 문자열로 변환 (UTF-8 BOM 포함하여 Excel 한글 깨짐 방지)
 */
export function recordsToCsv(records: DailyAdRecord[]): string {
  const headers = [
    "date",
    "channel",
    "sub_channel",
    "campaign_id",
    "campaign_name",
    "ad_group",
    "creative_id",
    "creative_name",
    "creative_format",
    "daily_budget",
    "spend",
    "impressions",
    "clicks",
    "conversions",
    "revenue",
    "ga4_conversions",
    "ga4_revenue",
    "ga4_conversions_source",
    "ga4_revenue_source",
    "target_roas",
    "target_cpa",
  ];

  const escapeCsv = (val: string | number) => {
    const s = String(val);
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const lines = [headers.join(",")];
  for (const r of records) {
    const convSource =
      r.ga4ConversionsSource ?? (r.ga4Source === "fallback" ? "fallback" : "measured");
    const revSource =
      r.ga4RevenueSource ?? (r.ga4Source === "fallback" ? "fallback" : "measured");
    lines.push(
      [
        r.date,
        r.channel,
        r.subChannel ?? "",
        r.campaignId,
        r.campaignName,
        r.adGroup,
        r.creativeId,
        r.creativeName,
        r.creativeFormat,
        r.dailyBudget,
        r.spend,
        r.impressions,
        r.clicks,
        r.conversions,
        r.revenue,
        convSource === "measured" ? r.ga4Conversions : "",
        revSource === "measured" ? r.ga4Revenue : "",
        convSource,
        revSource,
        r.targetRoas,
        r.targetCpa,
      ]
        .map(escapeCsv)
        .join(",")
    );
  }

  return "\uFEFF" + lines.join("\n");
}

/**
 * DailyAdRecord 배열을 Excel(.xlsx) ArrayBuffer로 변환 (sub_channel 및 GA4 실측/대체 출처 보존)
 */
export function recordsToXlsxBuffer(records: DailyAdRecord[]): ArrayBuffer {
  const rows = records.map((r) => {
    const convSource =
      r.ga4ConversionsSource ?? (r.ga4Source === "fallback" ? "fallback" : "measured");
    const revSource =
      r.ga4RevenueSource ?? (r.ga4Source === "fallback" ? "fallback" : "measured");
    return {
      date: r.date,
      channel: r.channel,
      sub_channel: r.subChannel ?? "",
      campaign_id: r.campaignId,
      campaign_name: r.campaignName,
      ad_group: r.adGroup,
      creative_id: r.creativeId,
      creative_name: r.creativeName,
      creative_format: r.creativeFormat,
      daily_budget: r.dailyBudget,
      spend: r.spend,
      impressions: r.impressions,
      clicks: r.clicks,
      conversions: r.conversions,
      revenue: r.revenue,
      ga4_conversions: convSource === "measured" ? r.ga4Conversions : "",
      ga4_revenue: revSource === "measured" ? r.ga4Revenue : "",
      ga4_conversions_source: convSource,
      ga4_revenue_source: revSource,
      target_roas: r.targetRoas,
      target_cpa: r.targetCpa,
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "AdData");
  const out = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
  return out instanceof ArrayBuffer ? out : new Uint8Array(out).buffer;
}
