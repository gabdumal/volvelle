import { type QueryKey, queryOptions } from "@tanstack/react-query";

import { queryFunctionWithAbort } from "@/shared/query/query-function-with-abort";

interface PropsOfCreateEntityQueries<
  TDetailArgs extends unknown[],
  TListArgs extends unknown[],
  TDetailData,
  TListData,
> {
  getDetail: (...args: TDetailArgs) => Promise<TDetailData>;
  getDetailQueryKey: (...args: TDetailArgs) => QueryKey;
  getList: (...args: TListArgs) => Promise<TListData>;
  getListQueryKey: (...args: TListArgs) => QueryKey;
}

/** Creates the consistent detail/list query pair used by ordinary named resources. */
const createEntityQueries = <
  TDetailArgs extends unknown[],
  TListArgs extends unknown[],
  TDetailData,
  TListData,
>({
  getDetail,
  getDetailQueryKey,
  getList,
  getListQueryKey,
}: PropsOfCreateEntityQueries<TDetailArgs, TListArgs, TDetailData, TListData>) => ({
  detail: (...args: TDetailArgs) =>
    queryOptions<TDetailData>({
      queryFn: queryFunctionWithAbort(async () => await getDetail(...args)),
      queryKey: getDetailQueryKey(...args),
    }),
  list: (...args: TListArgs) =>
    queryOptions<TListData>({
      queryFn: queryFunctionWithAbort(async () => await getList(...args)),
      queryKey: getListQueryKey(...args),
    }),
});

export { createEntityQueries };
