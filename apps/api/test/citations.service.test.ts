import { describe, expect, it, vi } from "vitest";

import { CitationsService } from "../src/agentic/citations.service.js";
import type { DatabaseService } from "../src/database/database.service.js";
import { expectApiError } from "./expect-api-error.js";

const CITATION_ID = "00000000-0000-4000-8000-000000000040";
const MESSAGE_ID = "00000000-0000-4000-8000-000000000041";

function makeService(database: Record<string, unknown>) {
  return new CitationsService(database as unknown as DatabaseService);
}

describe("CitationsService", () => {
  it("lists citations only for a message in a conversation the owner owns", async () => {
    const findMany = vi.fn();
    const service = makeService({
      message: { findFirst: vi.fn().mockResolvedValue(null) },
      citation: { findMany },
    });

    await expectApiError(service.listForMessage("owner-a", MESSAGE_ID), "CITATION_NOT_FOUND", 404);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("returns a visual-change citation with its drawing region", async () => {
    const service = makeService({
      citation: {
        findFirst: vi.fn().mockResolvedValue({
          citationType: "VISUAL_CHANGE",
          analysisId: "analysis-1",
          detectedChangeId: "change-1",
          detectedChange: { id: "change-1", sequence: 7 },
          artifactId: "artifact-1",
          normalizedRegion: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
        }),
      },
    });

    const source = await service.source("owner-a", CITATION_ID);

    expect(source).toEqual({
      type: "visual_change",
      analysisId: "analysis-1",
      changeId: "change-1",
      changeSequence: 7,
      artifactId: "artifact-1",
      region: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
    });
  });

  it("prefers the knowledge chunk's page and excerpt for a document citation", async () => {
    const service = makeService({
      citation: {
        findFirst: vi.fn().mockResolvedValue({
          citationType: "DOCUMENT_CHUNK",
          knowledgeDocumentId: "doc-1",
          knowledgeVersionId: "version-1",
          knowledgeChunkId: "chunk-1",
          pageNumber: 2,
          sectionTitle: "Citation fallback",
          excerpt: "fallback excerpt",
          knowledgeDocument: {
            id: "doc-1",
            originalName: "Specification.pdf",
            status: "READY",
            activeVersionId: "version-1",
          },
          knowledgeVersion: {
            id: "version-1",
            revisionLabel: "Rev B",
            effectiveDate: null,
          },
          knowledgeChunk: {
            id: "chunk-1",
            pageNumber: 5,
            sectionTitle: "Doors",
            excerpt: "Doors are rated for 60 minutes.",
          },
        }),
      },
    });

    const source = await service.source("owner-a", CITATION_ID);

    expect(source).toMatchObject({
      type: "document_chunk",
      documentName: "Specification.pdf",
      revisionLabel: "Rev B",
      page: 5,
      section: "Doors",
      excerpt: "Doors are rated for 60 minutes.",
    });
  });

  it("falls back to the citation's own page and a generic name when the chunk and document are missing", async () => {
    const service = makeService({
      citation: {
        findFirst: vi.fn().mockResolvedValue({
          citationType: "DOCUMENT_CHUNK",
          knowledgeDocumentId: null,
          knowledgeVersionId: null,
          knowledgeChunkId: null,
          pageNumber: 3,
          sectionTitle: "Notes",
          excerpt: "Stored excerpt",
          knowledgeDocument: null,
          knowledgeVersion: null,
          knowledgeChunk: null,
        }),
      },
    });

    const source = await service.source("owner-a", CITATION_ID);

    expect(source).toMatchObject({
      type: "document_chunk",
      documentName: "Supporting document",
      documentStatus: null,
      revisionLabel: null,
      page: 3,
      section: "Notes",
      excerpt: "Stored excerpt",
    });
  });

  it("reports a missing or unowned citation as not found", async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const service = makeService({ citation: { findFirst } });

    await expectApiError(service.source("owner-a", CITATION_ID), "CITATION_NOT_FOUND", 404);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: CITATION_ID, project: { ownerId: "owner-a" } },
      }),
    );
  });
});
