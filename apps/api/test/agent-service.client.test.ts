import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AgentServiceClient } from "../src/agentic/agent-service.client.js";

const TOKEN = "test-agent-token-that-is-at-least-32-chars";
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("AGENT_INTERNAL_TOKEN", TOKEN);
  vi.stubEnv("AGENT_SERVICE_URL", "http://agent.test/");
  vi.stubEnv("AGENT_ENABLED", "true");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("AgentServiceClient", () => {
  it("refuses to call the agent without a long enough token", async () => {
    vi.stubEnv("AGENT_INTERNAL_TOKEN", "short");

    await expect(new AgentServiceClient().executeIngestion("job-1", "corr-1")).rejects.toThrow(
      "AGENT_INTERNAL_TOKEN is not configured.",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts an ingestion job with the internal token and correlation id", async () => {
    fetchMock.mockResolvedValue(new Response("{}"));

    await new AgentServiceClient().executeIngestion("job-1", "corr-1");

    expect(fetchMock).toHaveBeenCalledWith(
      "http://agent.test/internal/v1/ingestion-jobs/job-1/execute",
      expect.objectContaining({
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-plandelta-internal-token": TOKEN,
          "x-correlation-id": "corr-1",
        },
        body: JSON.stringify({ jobId: "job-1", correlationId: "corr-1" }),
      }),
    );
  });

  it("surfaces the agent's HTTP status when a call fails", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 503 }));

    await expect(new AgentServiceClient().executeIngestion("job-1", "corr-1")).rejects.toThrow(
      "Agent service returned HTTP 503.",
    );
  });

  it("reports offline without a request when the agent is disabled", async () => {
    vi.stubEnv("AGENT_ENABLED", "false");

    await expect(new AgentServiceClient().capabilities()).resolves.toEqual({
      available: false,
      provider: "offline",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports offline when the readiness check cannot be reached", async () => {
    fetchMock.mockRejectedValue(new Error("connection refused"));

    await expect(new AgentServiceClient().capabilities()).resolves.toEqual({
      available: false,
      provider: "offline",
    });
  });
});
