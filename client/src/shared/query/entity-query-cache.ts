import type { QueryClient, QueryKey } from "@tanstack/react-query";

interface PropsOfSynchronizeEntityInQueryCache<TEntity> {
  detailQueryKey: QueryKey;
  entity: TEntity;
  listQueryKey: QueryKey;
  queryClient: QueryClient;
}

interface PropsOfRemoveEntityFromQueryCache {
  detailQueryKey: QueryKey;
  listQueryKey: QueryKey;
  queryClient: QueryClient;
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

const removeEntityFromQueryCache = async ({
  detailQueryKey,
  listQueryKey,
  queryClient,
}: PropsOfRemoveEntityFromQueryCache): Promise<void> => {
  queryClient.removeQueries({ exact: true, queryKey: detailQueryKey });
  await queryClient.invalidateQueries({ queryKey: listQueryKey });
};

export { removeEntityFromQueryCache, synchronizeEntityInQueryCache };
