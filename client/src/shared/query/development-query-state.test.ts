import { describe, expect, it } from "vite-plus/test";

import { applyDevelopmentQueryState } from "@/shared/query/development-query-state";

describe("development query state overrides", () => {
  it("does nothing for the normal null state", async () => {
    await expect(
      applyDevelopmentQueryState({ queryId: "projects:list", queryState: null }),
    ).resolves.toBeUndefined();
  });

  it("keeps a query pending for the configured pending state", async () => {
    const pendingState = applyDevelopmentQueryState({
      queryId: "projects:list",
      queryState: "pending",
    }).then(() => "resolved");

    await expect(Promise.race([pendingState, Promise.resolve("pending")])).resolves.toBe("pending");
  });
});
