import { describe, expect, it, vi } from "vitest";

import { AgenticQueueService } from "../src/agentic/agentic-queue.service.js";
import type { DatabaseService } from "../src/database/database.service.js";

const RUN_ID = "00000000-0000-4000-8000-000000000050";
const JOB_ID = "00000000-0000-4000-8000-000000000051";
const FUTURE = new Date(Date.now() + 60_000);
const PAST = new Date(Date.now() - 60_000);
const anyDate: unknown = expect.any(Date);

function containing(fields: Record<string, unknown>): unknown {
  return expect.objectContaining(fields);
}

function makeService(database: Record<string, unknown>) {
  return new AgenticQueueService(database as unknown as DatabaseService);
}

describe("AgenticQueueService failure handling", () => {
  it("requeues an ingestion job that still has attempts and releases its lease", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const service = makeService({
      ingestionJob: {
        findUnique: vi.fn().mockResolvedValue({ attemptCount: 1, maxAttempts: 3 }),
        updateMany,
      },
    });

    await service.failIngestion(JOB_ID, "worker-a");

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: JOB_ID, leaseOwner: "worker-a" },
      data: containing({
        status: "RETRYING",
        currentStage: "retry_scheduled",
        nextAttemptAt: anyDate,
        failureCode: null,
        completedAt: null,
        leaseOwner: null,
        leaseExpiresAt: null,
        heartbeatAt: null,
      }),
    });
  });

  it("fails an ingestion job once its attempts are used up", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const service = makeService({
      ingestionJob: {
        findUnique: vi.fn().mockResolvedValue({ attemptCount: 3, maxAttempts: 3 }),
        updateMany,
      },
    });

    await service.failIngestion(JOB_ID, "worker-a");

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: containing({
          status: "FAILED",
          currentStage: "failed",
          nextAttemptAt: null,
          failureCode: "KNOWLEDGE_INGESTION_FAILED",
          completedAt: anyDate,
        }),
      }),
    );
  });

  it("does nothing when the ingestion job no longer exists", async () => {
    const updateMany = vi.fn();
    const service = makeService({
      ingestionJob: { findUnique: vi.fn().mockResolvedValue(null), updateMany },
    });

    await service.failIngestion(JOB_ID, "worker-a");

    expect(updateMany).not.toHaveBeenCalled();
  });

  it("requeues a failed agent run with attempts and time remaining", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const service = makeService({
      agentRun: {
        findUnique: vi.fn().mockResolvedValue({
          attemptCount: 1,
          maxAttempts: 3,
          cancellationRequested: false,
          deadlineAt: FUTURE,
        }),
        updateMany,
      },
    });

    await service.failRun(RUN_ID, "worker-a", "AGENT_PROVIDER_FAILED");

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: RUN_ID, leaseOwner: "worker-a" },
      data: containing({
        status: "QUEUED",
        nextAttemptAt: anyDate,
        failureCode: "AGENT_PROVIDER_FAILED",
        completedAt: null,
        leaseOwner: null,
      }),
    });
  });

  it("cancels rather than retries a run that was cancelled by the user", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const service = makeService({
      agentRun: {
        findUnique: vi.fn().mockResolvedValue({
          attemptCount: 1,
          maxAttempts: 3,
          cancellationRequested: true,
          deadlineAt: FUTURE,
        }),
        updateMany,
      },
    });

    await service.failRun(RUN_ID, "worker-a", "AGENT_PROVIDER_FAILED");

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: containing({
          status: "CANCELLED",
          failureCode: "AGENT_CANCELLED",
          nextAttemptAt: null,
          completedAt: anyDate,
        }),
      }),
    );
  });

  it("expires rather than retries a run whose deadline has passed", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const service = makeService({
      agentRun: {
        findUnique: vi.fn().mockResolvedValue({
          attemptCount: 1,
          maxAttempts: 3,
          cancellationRequested: false,
          deadlineAt: PAST,
        }),
        updateMany,
      },
    });

    await service.failRun(RUN_ID, "worker-a", "AGENT_PROVIDER_FAILED");

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: containing({
          status: "EXPIRED",
          failureCode: "AGENT_TIMEOUT",
          nextAttemptAt: null,
        }),
      }),
    );
  });

  it("fails a run whose attempts are exhausted, keeping the supplied code", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const service = makeService({
      agentRun: {
        findUnique: vi.fn().mockResolvedValue({
          attemptCount: 3,
          maxAttempts: 3,
          cancellationRequested: false,
          deadlineAt: FUTURE,
        }),
        updateMany,
      },
    });

    await service.failRun(RUN_ID, "worker-a", "AGENT_PROVIDER_FAILED");

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: containing({
          status: "FAILED",
          failureCode: "AGENT_PROVIDER_FAILED",
          nextAttemptAt: null,
        }),
      }),
    );
  });

  it("reports queued depth for agent runs and ingestion jobs separately", async () => {
    const service = makeService({
      agentRun: { count: vi.fn().mockResolvedValue(4) },
      ingestionJob: { count: vi.fn().mockResolvedValue(2) },
    });

    await expect(service.depths()).resolves.toEqual({ agentRuns: 4, ingestionJobs: 2 });
  });
});
