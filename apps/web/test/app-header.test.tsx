import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppHeader } from "../components/app-header";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("AppHeader", () => {
  it("links to new comparisons and the public workspace when live processing is on", async () => {
    vi.stubEnv("NEXT_PUBLIC_LIVE_PROCESSING_ENABLED", "true");

    render(await AppHeader());

    expect(screen.getByRole("link", { name: "New comparison" })).toHaveAttribute(
      "href",
      "/app/projects/new",
    );
    expect(screen.getByRole("link", { name: "Open public workspace" })).toHaveAttribute(
      "href",
      "/auth/guest",
    );
  });

  it("shows live actions as offline in portfolio mode", async () => {
    vi.stubEnv("NEXT_PUBLIC_LIVE_PROCESSING_ENABLED", "false");

    render(await AppHeader());

    expect(screen.getByRole("status", { name: "Live processing offline" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Live access offline" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New comparison" })).not.toBeInTheDocument();
  });
});
