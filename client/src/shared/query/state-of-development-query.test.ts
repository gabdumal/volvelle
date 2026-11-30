import { describe, expect, it } from "vite-plus/test";

import { applyStateOfDevelopmentQuery } from "@/shared/query/state-of-development-query";

describe("development query state overrides", () => {
  it("does nothing for the normal null state", async () => {
    await expect(
      applyStateOfDevelopmentQuery({ idOfQuery: "projects:list", stateOfQuery: null }),
    ).resolves.toBeUndefined();
  });

  it("keeps a query pending for the configured pending state", async () => {
    const pendingState = applyStateOfDevelopmentQuery({
      idOfQuery: "projects:list",
      stateOfQuery: "pending",
    }).then(() => "resolved");

    await expect(Promise.race([pendingState, Promise.resolve("pending")])).resolves.toBe("pending");
  });
});
