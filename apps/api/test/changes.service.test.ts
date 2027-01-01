import { describe, expect, it, vi } from "vitest";

import type { ChangeListQueryDto } from "../src/changes/change-query.dto.js";
import { ChangesService } from "../src/changes/changes.service.js";
import type { DatabaseService } from "../src/database/database.service.js";
import { expectApiError } from "./expect-api-error.js";

const ANALYSIS_ID = "00000000-0000-4000-8000-000000000020";

function query(overrides: Partial<ChangeListQueryDto> = {}): ChangeListQueryDto {
  return { limit: 50, ...overrides };
}

describe("ChangesService", () => {
  it("scopes the analysis lookup to the authenticated owner", async () => {
    const count = vi.fn().mockResolvedValue(0);
    const findMany = vi.fn();
    const service = new ChangesService({
      analysis: { count },
      detectedChange: { findMany },
    } as unknown as DatabaseService);

    await expectApiError(service.list("owner-a", ANALYSIS_ID, query()), "ANALYSIS_NOT_FOUND", 404);
    expect(count).toHaveBeenCalledWith({
      where: { id: ANALYSIS_ID, project: { ownerId: "owner-a" } },
    });
    expect(findMany).not.toHaveBeenCalled();
  });

  it("applies every filter and pages by sequence using a next cursor", async () => {
    const findMany = vi.fn().mockResolvedValue([{ sequence: 4 }, { sequence: 5 }, { sequence: 6 }]);
    const service = new ChangesService({
      analysis: { count: vi.fn().mockResolvedValue(1) },
      detectedChange: { findMany },
    } as unknown as DatabaseService);

    const result = await service.list(
      "owner-a",
      ANALYSIS_ID,
      query({
        type: "MODIFIED",
        category: "DOOR",
        minimumConfidence: 0.8,
        affectedTrade: "electrical",
        cursor: 3,
        limit: 2,
      }),
    );

    expect(findMany).toHaveBeenCalledWith({
      where: {
        analysisId: ANALYSIS_ID,
        changeType: "MODIFIED",
        category: "DOOR",
        confidence: { gte: 0.8 },
        affectedTrades: { has: "electrical" },
        sequence: { gt: 3 },
      },
      orderBy: { sequence: "asc" },
      take: 3,
    });
    expect(result).toEqual({ items: [{ sequence: 4 }, { sequence: 5 }], nextCursor: 5 });
  });

  it("returns no next cursor on the last page", async () => {
    const service = new ChangesService({
      analysis: { count: vi.fn().mockResolvedValue(1) },
      detectedChange: { findMany: vi.fn().mockResolvedValue([{ sequence: 9 }]) },
    } as unknown as DatabaseService);

    const result = await service.list("owner-a", ANALYSIS_ID, query({ limit: 2 }));

    expect(result).toEqual({ items: [{ sequence: 9 }], nextCursor: null });
  });
});
