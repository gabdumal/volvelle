import { QueryClient } from "@tanstack/react-query";
import { isNotFound } from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { DefinitionOfEntity } from "@/shared/lib/entity";

import { loadEntityOfRoute, loadQueryOfRoute } from "@/shared/router/loading-of-resource";

const INDEX_OF_EMPTY_COLLECTION = 0;
const EXPECTED_QUERY_FUNCTION_CALL_COUNT_AFTER_INVALIDATION = 2;
const queryClients: QueryClient[] = [];

const createQueryClient = (): QueryClient => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClients.push(queryClient);
  return queryClient;
};

afterEach(() => {
  for (const queryClient of queryClients) {
    queryClient.clear();
  }
  queryClients.length = INDEX_OF_EMPTY_COLLECTION;
});

describe("resource route loading", () => {
  it("loads a query into the shared Query cache", async () => {
    const queryClient = createQueryClient();
    const queryFn = vi.fn(async () => await Promise.resolve({ id: "resource-1" }));
    const optionsOfQuery = { queryFn, queryKey: ["resources", "detail", "resource-1"] as const };

    await expect(loadQueryOfRoute({ optionsOfQuery, queryClient })).resolves.toEqual({
      id: "resource-1",
    });
    expect(queryClient.getQueryData(optionsOfQuery.queryKey)).toEqual({ id: "resource-1" });
    expect(queryFn).toHaveBeenCalledOnce();
  });

  it("refetches a cached query after explicit invalidation", async () => {
    const queryClient = createQueryClient();
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce("first response")
      .mockResolvedValueOnce("updated response");
    const optionsOfQuery = { queryFn, queryKey: ["resources", "list"] as const };

    await loadQueryOfRoute({ optionsOfQuery, queryClient });
    await queryClient.invalidateQueries({ queryKey: optionsOfQuery.queryKey });
    await expect(loadQueryOfRoute({ optionsOfQuery, queryClient })).resolves.toBe(
      "updated response",
    );

    expect(queryFn).toHaveBeenCalledTimes(EXPECTED_QUERY_FUNCTION_CALL_COUNT_AFTER_INVALIDATION);
  });

  it("returns the loaded entity while caching it for route descendants", async () => {
    const queryClient = createQueryClient();
    const entity = { id: "resource-1", name: "Example" };
    const optionsOfQuery = {
      queryFn: async () => await Promise.resolve(entity),
      queryKey: ["resources", "detail", "resource-1"] as const,
    };
    const definitionOfEntity = {
      isLoadError: () => false,
      isNotFoundError: () => false,
      names: { indefiniteArticle: "a", plural: "resources", singular: "resource" },
    } satisfies DefinitionOfEntity;

    await expect(
      loadEntityOfRoute({
        definitionOfEntity,
        idOfRoute: "/projects/$idOfProject",
        optionsOfQuery,
        queryClient,
      }),
    ).resolves.toBe(entity);
    expect(queryClient.getQueryData(optionsOfQuery.queryKey)).toBe(entity);
  });

  it("propagates recognized resource loading failures unchanged", async () => {
    const queryClient = createQueryClient();
    const loadError = new Error("Unable to load resource");
    const optionsOfQuery = {
      queryFn: async () => await Promise.reject<{ id: string }>(loadError),
      queryKey: ["resources", "detail", "resource-1"] as const,
    };
    const definitionOfEntity = {
      isLoadError: (error: unknown) => error === loadError,
      isNotFoundError: () => false,
      names: { indefiniteArticle: "a", plural: "resources", singular: "resource" },
    } satisfies DefinitionOfEntity;
    const resultOfRoute = await loadEntityOfRoute({
      definitionOfEntity,
      idOfRoute: "/projects/$idOfProject",
      optionsOfQuery,
      queryClient,
    }).catch((error: unknown) => error);

    expect(resultOfRoute).toBe(loadError);
  });

  it("does not disguise unexpected errors as resource load failures", async () => {
    const queryClient = createQueryClient();
    const unexpectedError = new TypeError("Unexpected programming error");
    const optionsOfQuery = {
      queryFn: async () => await Promise.reject<{ id: string }>(unexpectedError),
      queryKey: ["resources", "detail", "resource-1"] as const,
    };
    const definitionOfEntity = {
      isLoadError: () => false,
      isNotFoundError: () => false,
      names: { indefiniteArticle: "a", plural: "resources", singular: "resource" },
    } satisfies DefinitionOfEntity;
    const resultOfRoute = await loadEntityOfRoute({
      definitionOfEntity,
      idOfRoute: "/projects/$idOfProject",
      optionsOfQuery,
      queryClient,
    }).catch((error: unknown) => error);

    expect(resultOfRoute).toBe(unexpectedError);
  });

  it("converts a recognized missing resource into Router not-found control flow", async () => {
    const queryClient = createQueryClient();
    const resourceError = new Error("Missing resource");
    const optionsOfQuery = {
      queryFn: async () => await Promise.reject<{ id: string }>(resourceError),
      queryKey: ["resources", "detail", "missing"] as const,
    };
    const definitionOfEntity = {
      isLoadError: () => true,
      isNotFoundError: (error: unknown) => error === resourceError,
      names: { indefiniteArticle: "a", plural: "resources", singular: "resource" },
    } satisfies DefinitionOfEntity;
    const resultOfRoute = await loadEntityOfRoute({
      definitionOfEntity,
      idOfRoute: "/projects/$idOfProject",
      optionsOfQuery,
      queryClient,
    }).catch((error: unknown) => error);

    expect(isNotFound(resultOfRoute)).toBe(true);
  });
});
