import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  DevelopmentQueryError,
  withDevelopmentQueryState,
} from "@/shared/lib/development/query-state";

const QUERY_IDENTIFIER = "projects:list";
const QUERY_RESULT = "project data";

const createQueryFunction = () => vi.fn(async () => await Promise.resolve(QUERY_RESULT));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("development query state", () => {
  it("uses the real query function when the development override is disabled", async () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("VITE_DEV_QUERY_STATE", "");
    const queryFn = createQueryFunction();

    await expect(withDevelopmentQueryState({ id: QUERY_IDENTIFIER, queryFn })).resolves.toBe(
      QUERY_RESULT,
    );
    expect(queryFn).toHaveBeenCalledOnce();
  });

  it("keeps the query pending when the matching pending state is selected", async () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("VITE_DEV_QUERY_STATE", `${QUERY_IDENTIFIER}:pending`);
    const queryFn = createQueryFunction();
    const queryPromise = withDevelopmentQueryState({ id: QUERY_IDENTIFIER, queryFn });
    const queryOutcome = await Promise.race([
      queryPromise.then(
        () => "resolved",
        () => "rejected",
      ),
      Promise.resolve("pending"),
    ]);

    expect(queryOutcome).toBe("pending");
    expect(queryFn).not.toHaveBeenCalled();
  });

  it("rejects when the matching error state is selected", async () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("VITE_DEV_QUERY_STATE", `${QUERY_IDENTIFIER}:error`);
    const queryFn = createQueryFunction();

    await expect(
      withDevelopmentQueryState({ id: QUERY_IDENTIFIER, queryFn }),
    ).rejects.toBeInstanceOf(DevelopmentQueryError);
    expect(queryFn).not.toHaveBeenCalled();
  });

  it("always uses the real query function outside development mode", async () => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("VITE_DEV_QUERY_STATE", `${QUERY_IDENTIFIER}:pending`);
    const queryFn = createQueryFunction();

    await expect(withDevelopmentQueryState({ id: QUERY_IDENTIFIER, queryFn })).resolves.toBe(
      QUERY_RESULT,
    );
    expect(queryFn).toHaveBeenCalledOnce();
  });
});
