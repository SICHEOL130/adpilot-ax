import researchData from "@/data/research-results.json";
import tsProductionValidationData from "@/data/ts-production-validation.json";

/**
 * src/data/research-results.json 및 src/data/ts-production-validation.json에서
 * 모든 사전 계산 연구·운영 엔진 검증 수치를 동적으로 파생합니다.
 * UI 화면(ResearchLabView, ResearchReportTab, DiagnosticsView, AboutProjectView)은
 * 하드코딩된 숫자 대신 이 모듈을 참조하여 검증 결과 파일 갱신 시 화면 전체가 자동 동기화됩니다.
 */
export const RESEARCH_JSON = researchData;
export const TS_VALIDATION_JSON = tsProductionValidationData;

export function getResearchSummary() {
  const {
    metadata,
    anomalyDetection,
    performanceForecast,
    budgetOptimization,
    agentEvaluation,
    abTesting,
  } = researchData;

  const findAnomaly = (keyword: string) =>
    anomalyDetection.models.find((m) => m.model.includes(keyword)) ??
    anomalyDetection.models[0];

  const ewmaV2 = findAnomaly("EWMA-Hybrid v2");
  const ewmaOnly =
    anomalyDetection.models.find((m) => m.model === "EWMA") ??
    anomalyDetection.models[0];
  const hybridV1 = findAnomaly("Legacy Hybrid v1");
  const isoForest = findAnomaly("Isolation Forest");
  const iqr = findAnomaly("IQR");
  const zScore = findAnomaly("Z-Score");

  const indVal = anomalyDetection.independentProductionValidation;
  const indV1 = indVal.comparison[0];
  const indV2 = indVal.comparison[1];

  const bestModelFor = (
    targetKey: keyof typeof performanceForecast.targets
  ) => {
    const models = performanceForecast.targets[targetKey].models;
    return [...models].sort((a, b) => b.r2 - a.r2)[0];
  };

  const bestForecast = {
    spend: bestModelFor("spend"),
    conversions: bestModelFor("conversions"),
    revenue: bestModelFor("revenue"),
    roas: bestModelFor("roas"),
  };

  const agentA = agentEvaluation.comparison[0];
  const agentB = agentEvaluation.comparison[1];
  const agentC = agentEvaluation.comparison[2];

  // TypeScript 실시간 운영 엔진 독립 Holdout 검증 실측치 (src/data/ts-production-validation.json 동적 로드)
  const tsProductionValidation = tsProductionValidationData;

  return {
    metadata,
    anomalyDetection,
    performanceForecast,
    budgetOptimization,
    agentEvaluation,
    abTesting,
    models: {
      count: anomalyDetection.models.length,
      ewmaV2,
      ewmaOnly,
      hybridV1,
      isoForest,
      iqr,
      zScore,
    },
    independentValidation: {
      ...indVal,
      v1: indV1,
      v2: indV2,
    },
    tsProductionValidation,
    bestForecast,
    agents: {
      a: agentA,
      b: agentB,
      c: agentC,
    },
  };
}
