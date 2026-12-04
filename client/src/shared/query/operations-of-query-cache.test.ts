import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  invalidateEntityInQueryCache,
  removeEntityFromQueryCache,
  synchronizeEntityInQueryCache,
} from "@/shared/query/operations-of-query-cache";

const KEY_OF_DETAIL_QUERY = ["resources", "detail", "resource-1"] as const;
const KEY_OF_LIST_QUERY = ["resources", "list"] as const;
const INITIAL_ENTITY = { id: "resource-1", name: "Before update" };
const UPDATED_ENTITY = { id: "resource-1", name: "After update" };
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

  queryClients.length = 0;
});

describe("entity query cache operations", () => {
  it("writes the returned entity and invalidates its collection query", async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(KEY_OF_DETAIL_QUERY, INITIAL_ENTITY);
    queryClient.setQueryData(KEY_OF_LIST_QUERY, [INITIAL_ENTITY]);

    await synchronizeEntityInQueryCache({
      entity: UPDATED_ENTITY,
      keyOfDetailQuery: KEY_OF_DETAIL_QUERY,
      keyOfListQuery: KEY_OF_LIST_QUERY,
      queryClient,
    });

    expect(queryClient.getQueryData(KEY_OF_DETAIL_QUERY)).toEqual(UPDATED_ENTITY);
    expect(queryClient.getQueryState(KEY_OF_LIST_QUERY)?.isInvalidated).toBe(true);
  });

  it("invalidates detail and collection queries without replacing cached detail data", async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(KEY_OF_DETAIL_QUERY, INITIAL_ENTITY);
    queryClient.setQueryData(KEY_OF_LIST_QUERY, [INITIAL_ENTITY]);

    await invalidateEntityInQueryCache({
      keyOfDetailQuery: KEY_OF_DETAIL_QUERY,
      keyOfListQuery: KEY_OF_LIST_QUERY,
      queryClient,
    });

    expect(queryClient.getQueryData(KEY_OF_DETAIL_QUERY)).toEqual(INITIAL_ENTITY);
    expect(queryClient.getQueryState(KEY_OF_DETAIL_QUERY)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(KEY_OF_LIST_QUERY)?.isInvalidated).toBe(true);
  });

  it("removes the deleted detail and invalidates its collection query", async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(KEY_OF_DETAIL_QUERY, INITIAL_ENTITY);
    queryClient.setQueryData(KEY_OF_LIST_QUERY, [INITIAL_ENTITY]);

    await removeEntityFromQueryCache({
      keyOfDetailQuery: KEY_OF_DETAIL_QUERY,
      keyOfListQuery: KEY_OF_LIST_QUERY,
      queryClient,
    });

    expect(queryClient.getQueryState(KEY_OF_DETAIL_QUERY)).toBeUndefined();
    expect(queryClient.getQueryState(KEY_OF_LIST_QUERY)?.isInvalidated).toBe(true);
  });
});
