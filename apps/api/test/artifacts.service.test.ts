import { describe, expect, it, vi } from "vitest";

import { ArtifactsService } from "../src/artifacts/artifacts.service.js";
import type { DatabaseService } from "../src/database/database.service.js";
import type { ObjectStorage } from "../src/storage/storage.types.js";
import { expectApiError } from "./expect-api-error.js";

const ANALYSIS_ID = "00000000-0000-4000-8000-000000000030";
const ARTIFACT_ID = "00000000-0000-4000-8000-000000000031";

function makeService(database: Record<string, unknown>, storage: Partial<ObjectStorage> = {}) {
  return new ArtifactsService(
    database as unknown as DatabaseService,
    storage as unknown as ObjectStorage,
  );
}

describe("ArtifactsService", () => {
  it("lists artifacts only for an analysis the owner can see", async () => {
    const findMany = vi.fn();
    const service = makeService({
      analysis: { count: vi.fn().mockResolvedValue(0) },
      analysisArtifact: { findMany },
    });

    await expectApiError(service.list("owner-a", ANALYSIS_ID), "ANALYSIS_NOT_FOUND", 404);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("returns an analysis's artifacts in creation order", async () => {
    const artifacts = [{ id: ARTIFACT_ID, kind: "OVERLAY" }];
    const count = vi.fn().mockResolvedValue(1);
    const findMany = vi.fn().mockResolvedValue(artifacts);
    const service = makeService({
      analysis: { count },
      analysisArtifact: { findMany },
    });

    const result = await service.list("owner-a", ANALYSIS_ID);

    expect(count).toHaveBeenCalledWith({
      where: { id: ANALYSIS_ID, project: { ownerId: "owner-a" } },
    });
    expect(findMany).toHaveBeenCalledWith({
      where: { analysisId: ANALYSIS_ID },
      select: expect.any(Object) as unknown,
      orderBy: { createdAt: "asc" },
    });
    expect(result).toEqual(artifacts);
  });

  it("does not read storage for an artifact the owner cannot see", async () => {
    const read = vi.fn();
    const service = makeService(
      { analysisArtifact: { findFirst: vi.fn().mockResolvedValue(null) } },
      { read },
    );

    await expectApiError(service.download("owner-a", ARTIFACT_ID), "ARTIFACT_NOT_FOUND", 404);
    expect(read).not.toHaveBeenCalled();
  });

  it("reads the stored bytes for an owned artifact", async () => {
    const artifact = { id: ARTIFACT_ID, storageKey: "analyses/a/overlay.png" };
    const findFirst = vi.fn().mockResolvedValue(artifact);
    const read = vi.fn().mockResolvedValue(Buffer.from("png"));
    const service = makeService({ analysisArtifact: { findFirst } }, { read });

    const result = await service.download("owner-a", ARTIFACT_ID);

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: ARTIFACT_ID, analysis: { project: { ownerId: "owner-a" } } },
    });
    expect(read).toHaveBeenCalledWith("analyses/a/overlay.png");
    expect(result.artifact).toBe(artifact);
    expect(result.bytes).toEqual(Buffer.from("png"));
  });
});
