import { type QueryKey, queryOptions } from "@tanstack/react-query";

import type {
  DataOfDevelopmentQuery,
  IdOfDevelopmentQuery,
} from "@/shared/development/registry-of-development-queries";

import { queryFunctionWithDevelopmentState } from "@/shared/query/development/query-function-with-development-state";

interface PropsOfCreateEntityQueries<
  TDetailArgs extends unknown[],
  TListArgs extends unknown[],
  TIdOfDetailQuery extends IdOfDevelopmentQuery,
  TIdOfListQuery extends IdOfDevelopmentQuery,
> {
  getDetail: (...args: TDetailArgs) => Promise<NoInfer<DataOfDevelopmentQuery<TIdOfDetailQuery>>>;
  getDetailQueryKey: (...args: TDetailArgs) => QueryKey;
  getList: (...args: TListArgs) => Promise<NoInfer<DataOfDevelopmentQuery<TIdOfListQuery>>>;
  getListQueryKey: (...args: TListArgs) => QueryKey;
  idOfDetailQuery: TIdOfDetailQuery;
  idOfListQuery: TIdOfListQuery;
}

/** Creates the consistent detail/list query pair used by ordinary named resources. */
const createEntityQueries = <
  TDetailArgs extends unknown[],
  TListArgs extends unknown[],
  TIdOfDetailQuery extends IdOfDevelopmentQuery,
  TIdOfListQuery extends IdOfDevelopmentQuery,
>({
  getDetail,
  getDetailQueryKey,
  getList,
  getListQueryKey,
  idOfDetailQuery,
  idOfListQuery,
}: PropsOfCreateEntityQueries<TDetailArgs, TListArgs, TIdOfDetailQuery, TIdOfListQuery>) => ({
  detail: (...args: TDetailArgs) =>
    queryOptions<DataOfDevelopmentQuery<TIdOfDetailQuery>>({
      queryFn: queryFunctionWithDevelopmentState(
        idOfDetailQuery,
        async () => await getDetail(...args),
      ),
      queryKey: getDetailQueryKey(...args),
    }),
  list: (...args: TListArgs) =>
    queryOptions<DataOfDevelopmentQuery<TIdOfListQuery>>({
      queryFn: queryFunctionWithDevelopmentState(idOfListQuery, async () => await getList(...args)),
      queryKey: getListQueryKey(...args),
    }),
});

export { createEntityQueries };
