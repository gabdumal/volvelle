import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { BadgeForTrialStatus } from "@/features/simulations/components/badge-for-trial-status";

describe("BadgeForTrialStatus", () => {
  it("provides readable labels for every trial state", () => {
    const statuses = [
      ["pending", "Pending"],
      ["running", "Running"],
      ["completed", "Completed"],
      ["truncated", "Truncated"],
      ["cancelled", "Cancelled"],
      ["failed", "Failed"],
      ["skipped", "Skipped"],
    ] as const;

    for (const [status, label] of statuses) {
      const markup = renderToStaticMarkup(<BadgeForTrialStatus status={status} />);
      expect(markup).toContain(label);
    }
  });

  it("retains an unknown status rather than hiding it", () => {
    const markup = renderToStaticMarkup(<BadgeForTrialStatus status="futureState" />);
    expect(markup).toContain("futureState");
  });
});
