import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  invalidateEntityInQueryCache,
  removeEntityFromQueryCache,
  synchronizeEntityInQueryCache,
} from "@/shared/query/entity-query-cache";

const DETAIL_QUERY_KEY = ["resources", "detail", "resource-1"] as const;
const LIST_QUERY_KEY = ["resources", "list"] as const;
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
    queryClient.setQueryData(DETAIL_QUERY_KEY, INITIAL_ENTITY);
    queryClient.setQueryData(LIST_QUERY_KEY, [INITIAL_ENTITY]);

    await synchronizeEntityInQueryCache({
      detailQueryKey: DETAIL_QUERY_KEY,
      entity: UPDATED_ENTITY,
      listQueryKey: LIST_QUERY_KEY,
      queryClient,
    });

    expect(queryClient.getQueryData(DETAIL_QUERY_KEY)).toEqual(UPDATED_ENTITY);
    expect(queryClient.getQueryState(LIST_QUERY_KEY)?.isInvalidated).toBe(true);
  });

  it("invalidates detail and collection queries without replacing cached detail data", async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(DETAIL_QUERY_KEY, INITIAL_ENTITY);
    queryClient.setQueryData(LIST_QUERY_KEY, [INITIAL_ENTITY]);

    await invalidateEntityInQueryCache({
      detailQueryKey: DETAIL_QUERY_KEY,
      listQueryKey: LIST_QUERY_KEY,
      queryClient,
    });

    expect(queryClient.getQueryData(DETAIL_QUERY_KEY)).toEqual(INITIAL_ENTITY);
    expect(queryClient.getQueryState(DETAIL_QUERY_KEY)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(LIST_QUERY_KEY)?.isInvalidated).toBe(true);
  });

  it("removes the deleted detail and invalidates its collection query", async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(DETAIL_QUERY_KEY, INITIAL_ENTITY);
    queryClient.setQueryData(LIST_QUERY_KEY, [INITIAL_ENTITY]);

    await removeEntityFromQueryCache({
      detailQueryKey: DETAIL_QUERY_KEY,
      listQueryKey: LIST_QUERY_KEY,
      queryClient,
    });

    expect(queryClient.getQueryState(DETAIL_QUERY_KEY)).toBeUndefined();
    expect(queryClient.getQueryState(LIST_QUERY_KEY)?.isInvalidated).toBe(true);
  });
});
