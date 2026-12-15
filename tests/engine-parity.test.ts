import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import {
  ParityDatasetFile,
  TsProductionValidationReport,
  evaluateTsProductionEngine,
} from "@/lib/ts-validation-runner";

describe("Python Research Engine vs TypeScript Production Engine Parity & Independent Measurement", () => {
  const filePath = path.resolve(
    __dirname,
    "../research/holdout_parity_dataset.json"
  );
  const validationOutputPath = path.resolve(
    __dirname,
    "../src/data/ts-production-validation.json"
  );
  const parityData = JSON.parse(
    fs.readFileSync(filePath, "utf-8")
  ) as ParityDatasetFile;
  const result = evaluateTsProductionEngine(parityData);

  if (process.env.WRITE_TS_VALIDATION === "true") {
    fs.writeFileSync(
      validationOutputPath,
      JSON.stringify(result, null, 2) + "\n",
      "utf-8"
    );
  }

  it("1. TS 코어 EWMA-Hybrid v2와 Python 연구용 predict_ewma_hybrid_v2의 예측 일치율(Parity)을 검증한다", () => {
    console.log(
      `[PARITY] Python vs TS EWMA-Hybrid v2 Core Agreement: ${result.coreParityMatched}/${result.evaluatedCampaignDays} (${result.coreParityAgreementPct}%)`
    );
    // 반올림(CTR/CVR 소수점 2자리 vs Python 4자리) 차이를 감안해 98.5% 이상 일치 검증
    expect(result.coreParityAgreementPct).toBeGreaterThanOrEqual(98.5);
  });

  it("2. 실제 운영 TypeScript 엔진(detectAnomalies)의 독립 Holdout 3시드 전체 합산(Micro) 및 시드별 평균(Macro) 성능이 검증 결과 파일과 일치한다", () => {
    console.log(
      `[TS PRODUCTION ENGINE - MICRO POOLED (${result.evaluatedCampaignDays.toLocaleString()} camp-days)] Precision=${result.microPooled.precision}% Recall=${result.microPooled.recall}% F1=${result.microPooled.f1}% FPR=${result.microPooled.fpr}% CM(TP=${result.microPooled.tp},FP=${result.microPooled.fp},TN=${result.microPooled.tn},FN=${result.microPooled.fn}) Time=${result.executionMs}ms`
    );
    console.log(
      `[TS PRODUCTION ENGINE - MACRO 3-SEED MEAN] Precision=${result.macroSeedMean.precision}% Recall=${result.macroSeedMean.recall}% F1=${result.macroSeedMean.f1}% FPR=${result.macroSeedMean.fpr}%`
    );

    const { tp, fp, tn, fn } = result.microPooled;
    expect(tp + fp + tn + fn).toBe(1215);
    expect(result.microPooled.recall).toBeGreaterThanOrEqual(75);

    // 실제 저장된 src/data/ts-production-validation.json과 100% 일치 검증 (하드코딩 방지)
    expect(fs.existsSync(validationOutputPath)).toBe(true);
    const stored = JSON.parse(
      fs.readFileSync(validationOutputPath, "utf-8")
    ) as TsProductionValidationReport;
    expect(stored.evaluatedCampaignDays).toBe(result.evaluatedCampaignDays);
    expect(stored.coreParityMatched).toBe(result.coreParityMatched);
    expect(stored.coreParityAgreementPct).toBe(result.coreParityAgreementPct);
    expect(stored.microPooled).toEqual(result.microPooled);
    expect(stored.macroSeedMean).toEqual(result.macroSeedMean);
  });
});
