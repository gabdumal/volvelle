import { describe, expect, it } from "vite-plus/test";

import { readSnapshotOfNavigationAvailability } from "@/shared/hooks/use-navigation-availability";

describe("navigation availability snapshot", () => {
  it("uses the Navigation API back and forward capabilities", () => {
    const snapshot = readSnapshotOfNavigationAvailability(
      { canGoBack: true, canGoForward: true },
      false,
    );

    expect(snapshot).toBe("back-and-forward");
  });

  it("uses the router fallback for back availability when the Navigation API is unavailable", () => {
    const snapshot = readSnapshotOfNavigationAvailability(null, true);

    expect(snapshot).toBe("back");
  });

  it("does not claim forward availability without the Navigation API", () => {
    const snapshot = readSnapshotOfNavigationAvailability(null, false);

    expect(snapshot).toBe("neither");
  });

  it("does not replace the Navigation API result with the router fallback", () => {
    const snapshot = readSnapshotOfNavigationAvailability(
      { canGoBack: false, canGoForward: true },
      true,
    );

    expect(snapshot).toBe("forward");
  });

  it("supports a back-only Navigation API snapshot", () => {
    const snapshot = readSnapshotOfNavigationAvailability(
      { canGoBack: true, canGoForward: false },
      false,
    );

    expect(snapshot).toBe("back");
  });
});
