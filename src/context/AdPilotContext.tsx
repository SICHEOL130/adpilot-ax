"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import {
  AdChannel,
  AnomalyItem,
  AnomalyStatus,
  AnomalyThresholds,
  AuditSummary,
  CampaignSetting,
  DailyAdRecord,
  DataSourceMode,
  DetectionBenchmarkResult,
  GeneratedReport,
  ReportType,
  SearchTermRecord,
  WorkflowRun,
  WorkflowType,
} from "@/lib/types";
import {
  DEMO_DATA_SEED,
  GROUND_TRUTH_ANOMALIES,
  generateDemoAdRecords,
  getDemoCampaignSettings,
  getDemoSearchTerms,
} from "@/lib/seed-data";
import {
  filterRecords,
  getDateBounds,
  isValidDateString,
  shiftDate,
} from "@/lib/metrics";
import {
  DEFAULT_ANOMALY_THRESHOLDS,
  OperationalDetectorModel,
  detectAnomalies,
  evaluateAnomalyDetection,
} from "@/lib/anomaly-detector";
import { auditCampaignSettings } from "@/lib/campaign-auditor";
import { executeWorkflow } from "@/lib/workflow-engine";
import { generateReport } from "@/lib/report-generator";

export type NavSection =
  | "overview"
  | "campaigns"
  | "agent"
  | "diagnostics"
  | "creative"
  | "automation"
  | "reports"
  | "data-sources"
  | "research"
  | "about";

export type DatePreset = "7d" | "14d" | "30d" | "90d" | "all" | "custom";

export interface DateRangeValidation {
  error: string | null;
  warning: string | null;
  dataMinDate: string;
  dataMaxDate: string;
}

interface AdPilotContextValue {
  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;

  // 데이터 소스
  records: DailyAdRecord[];
  dataSourceMode: DataSourceMode;
  uploadedFileName: string | null;
  uploadWarnings: string[];
  loadUploadedRecords: (
    newRecords: DailyAdRecord[],
    fileName: string,
    warnings: string[]
  ) => void;
  resetToDemoData: () => void;

  // 글로벌 필터 (Overview / Campaigns 연동)
  datePreset: DatePreset;
  setDatePreset: (preset: DatePreset) => void;
  customStartDate: string;
  customEndDate: string;
  setCustomDateRange: (start: string, end: string) => void;
  dateRangeValidation: DateRangeValidation;
  resetFilters: () => void;
  selectedChannels: AdChannel[];
  toggleChannel: (channel: AdChannel) => void;
  setSelectedChannels: (channels: AdChannel[]) => void;
  selectedCampaignId: string;
  setSelectedCampaignId: (id: string) => void;
  filteredRecords: DailyAdRecord[];
  activeDateRange: { startDate: string; endDate: string };

  // 캠페인 설정 & 검수
  campaigns: CampaignSetting[];
  addCampaignSetting: (campaign: CampaignSetting) => void;
  resetCampaignSettings: () => void;
  auditSummary: AuditSummary;

  // 검색어
  searchTerms: SearchTermRecord[];

  // 이상 탐지
  detectorModel: OperationalDetectorModel;
  setDetectorModel: (m: OperationalDetectorModel) => void;
  thresholds: AnomalyThresholds;
  setThresholds: React.Dispatch<React.SetStateAction<AnomalyThresholds>>;
  resetThresholds: () => void;
  anomalies: AnomalyItem[];
  updateAnomalyStatus: (id: string, status: AnomalyStatus) => void;
  benchmark: DetectionBenchmarkResult;

  // 자동화 워크플로우 & 리포트 기록
  workflowRuns: WorkflowRun[];
  runWorkflowNow: (type: WorkflowType) => WorkflowRun;
  reports: GeneratedReport[];
  createReportNow: (type: ReportType, targetCampaignId?: string) => GeneratedReport;
}

const AdPilotContext = createContext<AdPilotContextValue | null>(null);

export const ALL_CHANNELS: AdChannel[] = [
  "Google Ads",
  "Meta Ads",
  "Naver Search",
  "Kakao Moment",
];

export function AdPilotProvider({ children }: { children: React.ReactNode }) {
  const [activeNav, setActiveNav] = useState<NavSection>("overview");
  const [records, setRecords] = useState<DailyAdRecord[]>(() =>
    generateDemoAdRecords(DEMO_DATA_SEED)
  );
  const [dataSourceMode, setDataSourceMode] = useState<DataSourceMode>("demo");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadWarnings, setUploadWarnings] = useState<string[]>([]);

  const [datePreset, setDatePreset] = useState<DatePreset>("30d");
  const [customStartDate, setCustomStartDate] = useState<string>("2026-11-15");
  const [customEndDate, setCustomEndDate] = useState<string>("2026-12-14");
  const [selectedChannels, setSelectedChannels] =
    useState<AdChannel[]>(ALL_CHANNELS);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("ALL");

  const [campaigns, setCampaigns] = useState<CampaignSetting[]>(() =>
    getDemoCampaignSettings()
  );
  const searchTerms = useMemo<SearchTermRecord[]>(() => dataSourceMode === "demo" ? getDemoSearchTerms() : [], [dataSourceMode]);

  const [detectorModel, setDetectorModel] =
    useState<OperationalDetectorModel>("ewma-hybrid-v2");
  const [thresholds, setThresholds] = useState<AnomalyThresholds>(
    DEFAULT_ANOMALY_THRESHOLDS
  );
  const [anomalyStatusMap, setAnomalyStatusMap] = useState<
    Record<string, AnomalyStatus>
  >({});

  // 초기 기본 워크플로우 실행 기록 2건 및 주간 리포트 1건 자동 생성 (실제 실행 측정치)
  const [workflowRuns, setWorkflowRuns] = useState<WorkflowRun[]>(() => {
    const initialRecords = generateDemoAdRecords(DEMO_DATA_SEED);
    const initialCampaigns = getDemoCampaignSettings();
    return [
      executeWorkflow({
        workflowType: "DAILY_MONITORING_PIPELINE",
        records: initialRecords,
        campaigns: initialCampaigns,
        dataSourceMode: "demo",
      }),
      executeWorkflow({
        workflowType: "CAMPAIGN_QA_PIPELINE",
        records: initialRecords,
        campaigns: initialCampaigns,
        dataSourceMode: "demo",
      }),
    ];
  });

  const auditSummary = useMemo(
    () => auditCampaignSettings(campaigns),
    [campaigns]
  );

  const rawAnomalies = useMemo(
    () => detectAnomalies(records, thresholds, { model: detectorModel }),
    [records, thresholds, detectorModel]
  );

  const anomalies = useMemo(
    () =>
      rawAnomalies.map((a) => ({
        ...a,
        status: anomalyStatusMap[a.id] ?? a.status,
      })),
    [rawAnomalies, anomalyStatusMap]
  );

  const benchmark = useMemo(
    () =>
      evaluateAnomalyDetection(
        records,
        dataSourceMode === "demo" ? GROUND_TRUTH_ANOMALIES : [],
        thresholds,
        detectorModel
      ),
    [records, dataSourceMode, thresholds, detectorModel]
  );

  const [reports, setReports] = useState<GeneratedReport[]>(() => {
    const initialRecords = generateDemoAdRecords(DEMO_DATA_SEED);
    const initialAnomalies = detectAnomalies(
      initialRecords,
      DEFAULT_ANOMALY_THRESHOLDS
    );
    const initialAudit = auditCampaignSettings(getDemoCampaignSettings());
    return [
      generateReport({
        type: "weekly",
        records: initialRecords,
        anomalies: initialAnomalies,
        auditSummary: initialAudit,
        dataSourceMode: "demo",
      }),
    ];
  });

  const dataBounds = useMemo(() => getDateBounds(records), [records]);

  const dateRangeValidation = useMemo<DateRangeValidation>(() => {
    const { minDate, maxDate } = dataBounds;
    if (datePreset !== "custom") {
      return { error: null, warning: null, dataMinDate: minDate, dataMaxDate: maxDate };
    }
    if (!isValidDateString(customStartDate) || !isValidDateString(customEndDate)) {
      return {
        error: "존재하지 않거나 형식이 잘못된 날짜입니다. 유효한 날짜(YYYY-MM-DD)를 입력해 주세요.",
        warning: null,
        dataMinDate: minDate,
        dataMaxDate: maxDate,
      };
    }
    if (customStartDate > customEndDate) {
      return {
        error: `시작일(${customStartDate})이 종료일(${customEndDate})보다 늦습니다. 시작일이 종료일보다 앞서도록 설정해 주세요.`,
        warning: null,
        dataMinDate: minDate,
        dataMaxDate: maxDate,
      };
    }
    if (customEndDate < minDate || customStartDate > maxDate) {
      return {
        error: `선택한 기간(${customStartDate} ~ ${customEndDate})에 해당하는 데이터가 없습니다. 현재 데이터 보유 기간은 ${minDate} ~ ${maxDate}입니다.`,
        warning: null,
        dataMinDate: minDate,
        dataMaxDate: maxDate,
      };
    }
    if (customStartDate < minDate || customEndDate > maxDate) {
      const clampedStart = customStartDate < minDate ? minDate : customStartDate;
      const clampedEnd = customEndDate > maxDate ? maxDate : customEndDate;
      return {
        error: null,
        warning: `선택한 기간(${customStartDate} ~ ${customEndDate}) 중 실제 데이터 보유 구간인 ${clampedStart} ~ ${clampedEnd}만 집계됩니다. (전체 보유 기간: ${minDate} ~ ${maxDate})`,
        dataMinDate: minDate,
        dataMaxDate: maxDate,
      };
    }
    return { error: null, warning: null, dataMinDate: minDate, dataMaxDate: maxDate };
  }, [dataBounds, datePreset, customStartDate, customEndDate]);

  const activeDateRange = useMemo(() => {
    const { minDate, maxDate } = dataBounds;
    if (datePreset === "custom") {
      return { startDate: customStartDate, endDate: customEndDate };
    }
    if (datePreset === "all") return { startDate: minDate, endDate: maxDate };
    const days =
      datePreset === "7d"
        ? 7
        : datePreset === "14d"
          ? 14
          : datePreset === "30d"
            ? 30
            : 90;
    const computedStart = shiftDate(maxDate, -(days - 1));
    return {
      startDate: computedStart < minDate ? minDate : computedStart,
      endDate: maxDate,
    };
  }, [dataBounds, datePreset, customStartDate, customEndDate]);

  const filteredRecords = useMemo(() => {
    if (dateRangeValidation.error) return [];
    return filterRecords(records, {
      startDate: activeDateRange.startDate,
      endDate: activeDateRange.endDate,
      channels: selectedChannels,
      campaignId: selectedCampaignId,
    });
  }, [
    records,
    activeDateRange,
    selectedChannels,
    selectedCampaignId,
    dateRangeValidation.error,
  ]);

  const setCustomDateRange = useCallback((start: string, end: string) => {
    setCustomStartDate(start);
    setCustomEndDate(end);
    setDatePreset("custom");
  }, []);

  const resetFilters = useCallback(() => {
    const { minDate, maxDate } = getDateBounds(records);
    setSelectedChannels(ALL_CHANNELS);
    setSelectedCampaignId("ALL");
    setCustomStartDate(minDate);
    setCustomEndDate(maxDate);
    setDatePreset(dataSourceMode === "demo" ? "30d" : "all");
  }, [records, dataSourceMode]);

  const toggleChannel = useCallback(
    (channel: AdChannel) => {
      setSelectedChannels((prev) => {
        if (prev.includes(channel)) {
          if (prev.length === 1) return prev; // 최소 1개 유지
          const next = prev.filter((c) => c !== channel);
          // 현재 선택된 캠페인이 해제된 매체에 속하면 전체 캠페인으로 안전 리셋
          if (selectedCampaignId !== "ALL") {
            const campMatch = records.find(
              (r) => r.campaignId === selectedCampaignId
            );
            if (campMatch && !next.includes(campMatch.channel)) {
              setSelectedCampaignId("ALL");
            }
          }
          return next;
        }
        return [...prev, channel];
      });
    },
    [records, selectedCampaignId]
  );

  const loadUploadedRecords = useCallback(
    (newRecords: DailyAdRecord[], fileName: string, warnings: string[]) => {
      const bounds = getDateBounds(newRecords);
      setRecords(newRecords);
      setDataSourceMode("uploaded");
      setUploadedFileName(fileName);
      setUploadWarnings(warnings);
      // 성과 데이터에는 설정 및 검색어 보고서가 포함되지 않으므로 샘플 기록을 섞지 않는다.
      setCampaigns([]);
      setReports([]);
      setWorkflowRuns([]);
      setAnomalyStatusMap({});
      setSelectedCampaignId("ALL");
      setSelectedChannels(ALL_CHANNELS);
      setCustomStartDate(bounds.minDate);
      setCustomEndDate(bounds.maxDate);
      setDatePreset("all");
    },
    []
  );

  const resetToDemoData = useCallback(() => {
    const demo = generateDemoAdRecords(DEMO_DATA_SEED);
    const bounds = getDateBounds(demo);
    setRecords(demo);
    setDataSourceMode("demo");
    setUploadedFileName(null);
    setUploadWarnings([]);
    setCampaigns(getDemoCampaignSettings());
    setReports([]);
    setWorkflowRuns([]);
    setAnomalyStatusMap({});
    setSelectedCampaignId("ALL");
    setSelectedChannels(ALL_CHANNELS);
    setCustomStartDate(shiftDate(bounds.maxDate, -29));
    setCustomEndDate(bounds.maxDate);
    setDatePreset("30d");
  }, []);

  const addCampaignSetting = useCallback((campaign: CampaignSetting) => {
    setCampaigns((prev) => [campaign, ...prev]);
  }, []);

  const resetCampaignSettings = useCallback(() => {
    setCampaigns(dataSourceMode === "demo" ? getDemoCampaignSettings() : []);
  }, [dataSourceMode]);

  const resetThresholds = useCallback(() => {
    setThresholds(DEFAULT_ANOMALY_THRESHOLDS);
  }, []);

  const updateAnomalyStatus = useCallback(
    (id: string, status: AnomalyStatus) => {
      setAnomalyStatusMap((prev) => ({ ...prev, [id]: status }));
    },
    []
  );

  const runWorkflowNow = useCallback(
    (type: WorkflowType): WorkflowRun => {
      const run = executeWorkflow({
        workflowType: type,
        records,
        campaigns,
        thresholds,
        dataSourceMode,
      });
      setWorkflowRuns((prev) => [run, ...prev]);
      return run;
    },
    [records, campaigns, thresholds, dataSourceMode]
  );

  const createReportNow = useCallback(
    (type: ReportType, targetCampaignId?: string): GeneratedReport => {
      const rpt = generateReport({
        type,
        records,
        anomalies,
        auditSummary,
        dataSourceMode,
        targetCampaignId,
      });
      setReports((prev) => [rpt, ...prev]);
      return rpt;
    },
    [records, anomalies, auditSummary, dataSourceMode]
  );

  return (
    <AdPilotContext.Provider
      value={{
        activeNav,
        setActiveNav,
        records,
        dataSourceMode,
        uploadedFileName,
        uploadWarnings,
        loadUploadedRecords,
        resetToDemoData,
        datePreset,
        setDatePreset,
        customStartDate,
        customEndDate,
        setCustomDateRange,
        dateRangeValidation,
        resetFilters,
        selectedChannels,
        toggleChannel,
        setSelectedChannels,
        selectedCampaignId,
        setSelectedCampaignId,
        filteredRecords,
        activeDateRange,
        campaigns,
        addCampaignSetting,
        resetCampaignSettings,
        auditSummary,
        searchTerms,
        detectorModel,
        setDetectorModel,
        thresholds,
        setThresholds,
        resetThresholds,
        anomalies,
        updateAnomalyStatus,
        benchmark,
        workflowRuns,
        runWorkflowNow,
        reports,
        createReportNow,
      }}
    >
      {children}
    </AdPilotContext.Provider>
  );
}

export function useAdPilot() {
  const ctx = useContext(AdPilotContext);
  if (!ctx) {
    throw new Error("useAdPilot must be used within AdPilotProvider");
  }
  return ctx;
}
