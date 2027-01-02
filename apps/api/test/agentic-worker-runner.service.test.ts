import { afterEach, describe, expect, it, vi } from "vitest";

import type { AgentRunFinalizerService } from "../src/agentic/agent-run-finalizer.service.js";
import type { AgentServiceClient } from "../src/agentic/agent-service.client.js";
import type { AgenticQueueService } from "../src/agentic/agentic-queue.service.js";
import { AgenticWorkerRunnerService } from "../src/agentic/agentic-worker-runner.service.js";

function setup(executeRun: ReturnType<typeof vi.fn>) {
  const queue = {
    recoverIngestion: vi.fn().mockResolvedValue([]),
    recoverRuns: vi.fn().mockResolvedValue([]),
    depths: vi.fn().mockResolvedValue({ agentRuns: 1, ingestionJobs: 0 }),
    claimIngestion: vi.fn().mockResolvedValue(null),
    claimRun: vi.fn().mockResolvedValue({ id: "run-1", correlationId: "corr-1" }),
    heartbeatRun: vi.fn(),
    failRun: vi.fn().mockResolvedValue(undefined),
  };
  const complete = vi.fn().mockResolvedValue(undefined);
  const service = new AgenticWorkerRunnerService(
    queue as unknown as AgenticQueueService,
    { executeRun } as unknown as AgentServiceClient,
    { complete } as unknown as AgentRunFinalizerService,
  );
  return { service, queue, complete };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("AgenticWorkerRunnerService", () => {
  it("stays idle when the agent is disabled", async () => {
    vi.stubEnv("AGENT_ENABLED", "false");
    const { service, queue } = setup(vi.fn());

    service.onApplicationBootstrap();
    await service.onApplicationShutdown();

    expect(queue.recoverRuns).not.toHaveBeenCalled();
  });

  it("finalizes the result of a claimed agent run", async () => {
    vi.stubEnv("AGENT_ENABLED", "true");
    const execution = { status: "completed" };
    const { service, queue, complete } = setup(vi.fn().mockResolvedValue(execution));

    service.onApplicationBootstrap();
    await service.onApplicationShutdown();

    expect(complete).toHaveBeenCalledWith("run-1", expect.any(String), execution);
    expect(queue.failRun).not.toHaveBeenCalled();
  });

  it("marks the run failed when the agent cannot execute it", async () => {
    vi.stubEnv("AGENT_ENABLED", "true");
    const { service, queue, complete } = setup(vi.fn().mockRejectedValue(new Error("down")));

    service.onApplicationBootstrap();
    await service.onApplicationShutdown();

    expect(queue.failRun).toHaveBeenCalledWith(
      "run-1",
      expect.any(String),
      "AGENT_MODEL_UNAVAILABLE",
    );
    expect(complete).not.toHaveBeenCalled();
  });
});
