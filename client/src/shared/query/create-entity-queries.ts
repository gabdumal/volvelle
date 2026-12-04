import { type QueryKey, queryOptions } from "@tanstack/react-query";

import { waitForStateOfDevelopmentQuery } from "@/shared/query/state-of-development-query";

type DevelopmentQueryResource = "projects" | "prototypes";

interface PropsOfCreateEntityQueries<
  TDetailArgs extends unknown[],
  TListArgs extends unknown[],
  TDetail,
  TList,
  TResourceName extends DevelopmentQueryResource,
> {
  getDetail: (...args: TDetailArgs) => Promise<TDetail>;
  getDetailQueryKey: (...args: TDetailArgs) => QueryKey;
  getList: (...args: TListArgs) => Promise<TList>;
  getListQueryKey: (...args: TListArgs) => QueryKey;
  resourceName: TResourceName;
}

/** Creates the consistent detail/list query pair used by ordinary named resources. */
const createEntityQueries = <
  TDetailArgs extends unknown[],
  TListArgs extends unknown[],
  TDetail,
  TList,
  TResourceName extends DevelopmentQueryResource,
>({
  getDetail,
  getDetailQueryKey,
  getList,
  getListQueryKey,
  resourceName,
}: PropsOfCreateEntityQueries<TDetailArgs, TListArgs, TDetail, TList, TResourceName>) => ({
  detail: (...args: TDetailArgs) =>
    queryOptions({
      queryFn: async () => {
        await waitForStateOfDevelopmentQuery(`${resourceName}:detail`);
        return await getDetail(...args);
      },
      queryKey: getDetailQueryKey(...args),
    }),
  list: (...args: TListArgs) =>
    queryOptions({
      queryFn: async () => {
        await waitForStateOfDevelopmentQuery(`${resourceName}:list`);
        return await getList(...args);
      },
      queryKey: getListQueryKey(...args),
    }),
});

export { createEntityQueries };
