import { describe, expect, it, vi } from "vitest";

import type { DatabaseService } from "../src/database/database.service.js";
import { ReportsService } from "../src/reports/reports.service.js";
import { expectApiError } from "./expect-api-error.js";

const ANALYSIS_ID = "00000000-0000-4000-8000-000000000070";

function makeService(database: Record<string, unknown>, summarizeAnalysis = vi.fn()) {
  return new ReportsService(database as unknown as DatabaseService, { summarizeAnalysis });
}

describe("ReportsService", () => {
  it("does not read a report for an analysis the owner cannot see", async () => {
    const findUnique = vi.fn();
    const service = makeService({
      analysis: { findFirst: vi.fn().mockResolvedValue(null) },
      analysisReport: { findUnique },
    });

    await expectApiError(service.get("owner-a", ANALYSIS_ID), "ANALYSIS_NOT_FOUND", 404);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("says a report is not ready when none has been written", async () => {
    const service = makeService({
      analysis: { findFirst: vi.fn().mockResolvedValue({ id: ANALYSIS_ID }) },
      analysisReport: { findUnique: vi.fn().mockResolvedValue(null) },
    });

    await expectApiError(service.get("owner-a", ANALYSIS_ID), "REPORT_NOT_READY", 404);
  });

  it("refuses to regenerate a report before the analysis completes", async () => {
    const summarizeAnalysis = vi.fn();
    const service = makeService(
      { analysis: { findFirst: vi.fn().mockResolvedValue({ status: "PROCESSING" }) } },
      summarizeAnalysis,
    );

    await expectApiError(service.regenerate("owner-a", ANALYSIS_ID), "ANALYSIS_NOT_COMPLETE", 409);
    expect(summarizeAnalysis).not.toHaveBeenCalled();
  });

  it("summarizes the detected changes and saves the regenerated report", async () => {
    const changes = [{ sequence: 1 }];
    const upsert = vi.fn().mockResolvedValue({ analysisId: ANALYSIS_ID });
    const summarizeAnalysis = vi.fn().mockResolvedValue({
      executiveSummary: "One change.",
      structuredSummary: {},
      provider: "deterministic",
      modelId: null,
      promptVersion: "1",
    });
    const service = makeService(
      {
        analysis: {
          findFirst: vi
            .fn()
            .mockResolvedValue({ status: "COMPLETED", analysisProfile: "CONSTRUCTION_DRAWING" }),
        },
        detectedChange: { findMany: vi.fn().mockResolvedValue(changes) },
        analysisReport: { upsert },
      },
      summarizeAnalysis,
    );

    await service.regenerate("owner-a", ANALYSIS_ID);

    expect(summarizeAnalysis).toHaveBeenCalledWith(changes, {
      analysisProfile: "CONSTRUCTION_DRAWING",
    });
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { analysisId: ANALYSIS_ID } }),
    );
  });
});
