import type { QueryClient, QueryKey } from "@tanstack/react-query";

interface PropsOfEntityQueryCacheOperation {
  keyOfDetailQuery: QueryKey;
  keyOfListQuery: QueryKey;
  queryClient: QueryClient;
}

interface PropsOfSynchronizeEntityInQueryCache<TEntity> extends PropsOfEntityQueryCacheOperation {
  entity: TEntity;
}

const synchronizeEntityInQueryCache = async <TEntity>({
  entity,
  keyOfDetailQuery,
  keyOfListQuery,
  queryClient,
}: PropsOfSynchronizeEntityInQueryCache<TEntity>): Promise<void> => {
  queryClient.setQueryData(keyOfDetailQuery, entity);
  await queryClient.invalidateQueries({ queryKey: keyOfListQuery });
};

const invalidateEntityInQueryCache = async ({
  keyOfDetailQuery,
  keyOfListQuery,
  queryClient,
}: PropsOfEntityQueryCacheOperation): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({ exact: true, queryKey: keyOfDetailQuery }),
    queryClient.invalidateQueries({ queryKey: keyOfListQuery }),
  ]);
};

const removeEntityFromQueryCache = async ({
  keyOfDetailQuery,
  keyOfListQuery,
  queryClient,
}: PropsOfEntityQueryCacheOperation): Promise<void> => {
  queryClient.removeQueries({ exact: true, queryKey: keyOfDetailQuery });
  await queryClient.invalidateQueries({ queryKey: keyOfListQuery });
};

export { invalidateEntityInQueryCache, removeEntityFromQueryCache, synchronizeEntityInQueryCache };
