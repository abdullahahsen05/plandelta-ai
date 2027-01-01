import { describe, expect, it } from "vitest";

import { decodeCursor, encodeCursor } from "../src/common/pagination.js";

const CURSOR = {
  timestamp: "2026-07-19T12:00:00.000Z",
  id: "00000000-0000-4000-8000-000000000060",
};

const encode = (value: string) => Buffer.from(value, "utf8").toString("base64url");

describe("timestamp cursors", () => {
  it("round-trips a cursor through its URL-safe form", () => {
    const encoded = encodeCursor(CURSOR);

    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeCursor(encoded)).toEqual(CURSOR);
  });

  it.each([
    ["text that is not JSON", encode("not json")],
    ["a missing field", encode(JSON.stringify({ id: CURSOR.id }))],
    ["an invalid timestamp", encode(JSON.stringify({ ...CURSOR, timestamp: "yesterday" }))],
    ["an invalid id", encode(JSON.stringify({ ...CURSOR, id: "42" }))],
  ])("rejects %s", (_label, value) => {
    expect(decodeCursor(value)).toBeNull();
  });
});
