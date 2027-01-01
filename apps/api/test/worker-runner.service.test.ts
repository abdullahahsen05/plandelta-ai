import { describe, expect, it, vi } from "vitest";

import type { AnalysisProcessorService } from "../src/worker/analysis-processor.service.js";
import type { JobQueueService } from "../src/worker/job-queue.service.js";
import { WorkerRunnerService } from "../src/worker/worker-runner.service.js";

const CLAIMED = { id: "analysis-1", attemptCount: 1 };

// Shutting down right after bootstrap lets exactly one loop iteration finish.
async function runOnce(process: ReturnType<typeof vi.fn>) {
  const fail = vi.fn().mockResolvedValue(undefined);
  const service = new WorkerRunnerService(
    {
      recoverStale: vi.fn().mockResolvedValue([]),
      claim: vi.fn().mockResolvedValue(CLAIMED),
      fail,
    } as unknown as JobQueueService,
    { process } as unknown as AnalysisProcessorService,
  );

  service.onApplicationBootstrap();
  await service.onApplicationShutdown();
  return { fail };
}

describe("WorkerRunnerService", () => {
  it("processes a claimed analysis", async () => {
    const process = vi.fn().mockResolvedValue(undefined);

    const { fail } = await runOnce(process);

    expect(process).toHaveBeenCalledWith(CLAIMED, expect.any(String), expect.any(Number));
    expect(fail).not.toHaveBeenCalled();
  });

  it("hands a processing error back to the queue", async () => {
    const error = new Error("vision failed");

    const { fail } = await runOnce(vi.fn().mockRejectedValue(error));

    expect(fail).toHaveBeenCalledWith(CLAIMED.id, expect.any(String), error);
  });
});
