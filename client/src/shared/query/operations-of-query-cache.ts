import type { QueryClient, QueryKey } from "@tanstack/react-query";

interface PropsOfEntityQueryCacheOperation {
  keyOfDetailQuery: QueryKey;
  keyOfListQuery: QueryKey;
  queryClient: QueryClient;
}

interface PropsOfSynchronizeQueryInQueryCache<TData> {
  data: TData;
  queryClient: QueryClient;
  queryKey: QueryKey;
}

interface PropsOfSynchronizeEntityInQueryCache<TEntity> extends PropsOfEntityQueryCacheOperation {
  entity: TEntity;
}

/** Invalidates several query families together while preserving prefix matching. */
const invalidateQueriesInQueryCache = async (
  queryClient: QueryClient,
  queryKeys: readonly QueryKey[],
): Promise<void> => {
  await Promise.all(
    queryKeys.map(async (queryKey) => {
      await queryClient.invalidateQueries({ queryKey });
    }),
  );
};

/** Removes exact cached resources, without accidentally clearing a related query family. */
const removeQueriesFromQueryCache = (
  queryClient: QueryClient,
  queryKeys: readonly QueryKey[],
): void => {
  for (const queryKey of queryKeys) {
    queryClient.removeQueries({ exact: true, queryKey });
  }
};

/** Replaces a cached query value with the authoritative response from a mutation. */
const synchronizeQueryInQueryCache = <TData>({
  data,
  queryClient,
  queryKey,
}: PropsOfSynchronizeQueryInQueryCache<TData>): void => {
  queryClient.setQueryData(queryKey, data);
};

const synchronizeEntityInQueryCache = async <TEntity>({
  entity,
  keyOfDetailQuery,
  keyOfListQuery,
  queryClient,
}: PropsOfSynchronizeEntityInQueryCache<TEntity>): Promise<void> => {
  synchronizeQueryInQueryCache({ data: entity, queryClient, queryKey: keyOfDetailQuery });
  await invalidateQueriesInQueryCache(queryClient, [keyOfListQuery]);
};

const invalidateEntityInQueryCache = async ({
  keyOfDetailQuery,
  keyOfListQuery,
  queryClient,
}: PropsOfEntityQueryCacheOperation): Promise<void> => {
  await invalidateQueriesInQueryCache(queryClient, [keyOfDetailQuery, keyOfListQuery]);
};

const removeEntityFromQueryCache = async ({
  keyOfDetailQuery,
  keyOfListQuery,
  queryClient,
}: PropsOfEntityQueryCacheOperation): Promise<void> => {
  removeQueriesFromQueryCache(queryClient, [keyOfDetailQuery]);
  await invalidateQueriesInQueryCache(queryClient, [keyOfListQuery]);
};

export {
  invalidateEntityInQueryCache,
  invalidateQueriesInQueryCache,
  removeEntityFromQueryCache,
  removeQueriesFromQueryCache,
  synchronizeEntityInQueryCache,
  synchronizeQueryInQueryCache,
};
