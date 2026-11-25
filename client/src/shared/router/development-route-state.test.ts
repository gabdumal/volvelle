import { describe, expect, it } from "vite-plus/test";

import { waitForRouteAbort } from "@/shared/router/development-route-state";

describe("development route pending gate", () => {
  it("remains pending until the Router aborts the loader invocation", async () => {
    const abortController = new AbortController();
    const gate = waitForRouteAbort(abortController.signal).then(() => "released");

    await expect(Promise.race([gate, Promise.resolve("pending")])).resolves.toBe("pending");

    abortController.abort();

    await expect(gate).resolves.toBe("released");
  });

  it("resolves immediately when the Router signal was already aborted", async () => {
    const abortController = new AbortController();
    abortController.abort();

    await waitForRouteAbort(abortController.signal);

    expect(abortController.signal.aborted).toBe(true);
  });
});
