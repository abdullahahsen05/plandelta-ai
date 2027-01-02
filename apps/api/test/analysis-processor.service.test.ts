import { describe, expect, it, vi } from "vitest";

import type { DatabaseService } from "../src/database/database.service.js";
import type { Analysis } from "../src/generated/prisma/client.js";
import type { LocalStorageProvider } from "../src/storage/local-storage.provider.js";
import type { ObjectStorage } from "../src/storage/storage.types.js";
import type { SummaryProvider } from "../src/summary/summary.types.js";
import { AnalysisProcessorService } from "../src/worker/analysis-processor.service.js";
import type { JobQueueService } from "../src/worker/job-queue.service.js";

const CLAIMED = { id: "analysis-1" } as unknown as Analysis;
const STORED = {
  id: "analysis-1",
  analysisProfile: "CONSTRUCTION_DRAWING",
  configuration: {},
  baselineRevision: { storageKey: "baseline.png" },
  candidateRevision: { storageKey: "candidate.png", selectedPage: 1 },
};

function setup(options: { stored: unknown; cancelled?: boolean; resultId?: string }) {
  const analyze = vi.fn().mockResolvedValue({ analysisId: options.resultId });
  const deletePrefix = vi.fn().mockResolvedValue(undefined);
  const inTransaction = vi.fn();
  const service = new AnalysisProcessorService(
    {
      analysis: { findUnique: vi.fn().mockResolvedValue(options.stored) },
      inTransaction,
    } as unknown as DatabaseService,
    {
      isCancellationRequested: vi.fn().mockResolvedValue(options.cancelled ?? false),
      advance: vi.fn(),
      heartbeat: vi.fn(),
    } as unknown as JobQueueService,
    { analyze },
    {
      provider: "LOCAL",
      createReadReference: vi.fn().mockResolvedValue({}),
    } as unknown as ObjectStorage,
    { deletePrefix } as unknown as LocalStorageProvider,
    {} as SummaryProvider,
  );
  return { service, analyze, deletePrefix, inTransaction };
}

describe("AnalysisProcessorService", () => {
  it("fails when the claimed analysis has been deleted", async () => {
    const { service, analyze } = setup({ stored: null });

    await expect(service.process(CLAIMED, "worker-a", 300)).rejects.toThrow(
      "Claimed analysis no longer exists.",
    );
    expect(analyze).not.toHaveBeenCalled();
  });

  it("stops before calling vision when cancellation was requested", async () => {
    const { service, analyze } = setup({ stored: STORED, cancelled: true });

    await expect(service.process(CLAIMED, "worker-a", 300)).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(analyze).not.toHaveBeenCalled();
  });

  it("discards scratch files when vision answers for another analysis", async () => {
    const { service, deletePrefix, inTransaction } = setup({
      stored: STORED,
      resultId: "analysis-2",
    });

    await expect(service.process(CLAIMED, "worker-a", 300)).rejects.toThrow(
      "Vision result analysis id mismatch.",
    );
    expect(deletePrefix).toHaveBeenCalledWith("analyses/analysis-1");
    expect(inTransaction).not.toHaveBeenCalled();
  });
});
