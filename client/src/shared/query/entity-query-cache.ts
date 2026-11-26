import type { QueryClient, QueryKey } from "@tanstack/react-query";

interface PropsOfEntityQueryCacheOperation {
  detailQueryKey: QueryKey;
  listQueryKey: QueryKey;
  queryClient: QueryClient;
}

interface PropsOfSynchronizeEntityInQueryCache<TEntity>
  extends PropsOfEntityQueryCacheOperation {
  entity: TEntity;
}

const synchronizeEntityInQueryCache = async <TEntity>({
  detailQueryKey,
  entity,
  listQueryKey,
  queryClient,
}: PropsOfSynchronizeEntityInQueryCache<TEntity>): Promise<void> => {
  queryClient.setQueryData(detailQueryKey, entity);
  await queryClient.invalidateQueries({ queryKey: listQueryKey });
};

const invalidateEntityInQueryCache = async ({
  detailQueryKey,
  listQueryKey,
  queryClient,
}: PropsOfEntityQueryCacheOperation): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({ exact: true, queryKey: detailQueryKey }),
    queryClient.invalidateQueries({ queryKey: listQueryKey }),
  ]);
};

const removeEntityFromQueryCache = async ({
  detailQueryKey,
  listQueryKey,
  queryClient,
}: PropsOfEntityQueryCacheOperation): Promise<void> => {
  queryClient.removeQueries({ exact: true, queryKey: detailQueryKey });
  await queryClient.invalidateQueries({ queryKey: listQueryKey });
};

export {
  invalidateEntityInQueryCache,
  removeEntityFromQueryCache,
  synchronizeEntityInQueryCache,
};
