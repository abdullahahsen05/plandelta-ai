import { BadRequestException, HttpStatus, type ArgumentsHost } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";

import { ApiExceptionFilter } from "../src/common/api-exception.filter.js";
import { ApiException } from "../src/common/api.exception.js";

function run(exception: unknown) {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ correlationId: "corr-1" }),
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;

  new ApiExceptionFilter().catch(exception, host);
  return { status, json };
}

describe("ApiExceptionFilter", () => {
  it("passes through an API exception's code, message, and details", () => {
    const { status, json } = run(
      new ApiException("PROJECT_LOCKED", "Locked.", HttpStatus.CONFLICT, { reason: "evidence" }),
    );

    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      error: {
        code: "PROJECT_LOCKED",
        message: "Locked.",
        details: { reason: "evidence" },
        correlationId: "corr-1",
      },
    });
  });

  it("reports validation messages as issues", () => {
    const { json } = run(new BadRequestException(["name should not be empty"]));

    expect(json).toHaveBeenCalledWith({
      error: {
        code: "REQUEST_FAILED",
        message: "One or more fields are invalid.",
        details: { issues: ["name should not be empty"] },
        correlationId: "corr-1",
      },
    });
  });

  it("does not leak an unexpected error's message to the client", () => {
    const { status, json } = run(new Error("password=hunter2"));

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      error: {
        code: "INTERNAL_ERROR",
        message: "The request could not be completed.",
        details: {},
        correlationId: "corr-1",
      },
    });
  });
});
