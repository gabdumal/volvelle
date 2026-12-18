import type { InfiniteData, QueryClient } from "@tanstack/react-query";

import type { ResponseOfTrialPage_Serialize } from "@/shared/api/generated/simulations/commands";

import { apiOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { queryFunctionWithDevelopmentState } from "@/shared/query/query-function-with-development-state";

const COUNT_OF_NO_TRIAL_PAGES = 0;

interface OptionsOfLoadedTrialPageRefresh {
  refreshAllPages?: boolean;
}

interface RefreshedTrialPage {
  offset: number;
  page: ResponseOfTrialPage_Serialize;
}

const getOffsetsOfTrialPagesToRefresh = (
  data: InfiniteData<ResponseOfTrialPage_Serialize, number>,
  refreshAllPages: boolean,
): number[] => {
  const indexOfNextPendingPage = data.pages.findIndex((page) =>
    page.items.some((trial) => trial.status === "pending"),
  );

  const offsets: number[] = [];
  data.pages.forEach((page, index) => {
    const offset = data.pageParams[index];
    const hasRunningTrials = page.items.some((trial) => trial.status === "running");
    const shouldRefreshPage =
      refreshAllPages || hasRunningTrials || index === indexOfNextPendingPage;
    if (typeof offset === "number" && shouldRefreshPage) {
      offsets.push(offset);
    }
  });
  return offsets;
};

const fetchTrialPages = async (
  queryClient: QueryClient,
  idOfSimulation: string,
  offsets: number[],
): Promise<RefreshedTrialPage[]> => {
  const queryOptions = queriesOfSimulation.trials(idOfSimulation);
  const { meta, queryKey } = queryOptions;
  const { signal } = new AbortController();
  return await Promise.all(
    offsets.map(async (offset) => {
      const queryFunction = queryFunctionWithDevelopmentState<"simulations:trials">(
        "simulations:trials",
        async () => await apiOfSimulation.listTrials(idOfSimulation, offset),
      );
      return {
        offset,
        page: await queryFunction({
          client: queryClient,
          meta,
          queryKey,
          signal,
        }),
      };
    }),
  );
};

interface RefreshedTrialPagesReplacement {
  originalData: InfiniteData<ResponseOfTrialPage_Serialize, number>;
  queryClient: QueryClient;
  queryKey: readonly unknown[];
  refreshedPages: RefreshedTrialPage[];
}

const replaceRefreshedTrialPages = ({
  originalData,
  queryClient,
  queryKey,
  refreshedPages,
}: RefreshedTrialPagesReplacement): void => {
  const pagesByOffset = new Map(refreshedPages.map(({ offset, page }) => [offset, page]));
  queryClient.setQueryData<InfiniteData<ResponseOfTrialPage_Serialize, number>>(
    queryKey,
    (current) => {
      if (current !== originalData) {
        return current;
      }

      return {
        ...current,
        pages: current.pages.map((page, index) => {
          const offset = current.pageParams[index];
          return typeof offset === "number" ? (pagesByOffset.get(offset) ?? page) : page;
        }),
      };
    },
  );
};

const invalidateTrialHistory = async (
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  refetchActive: boolean,
): Promise<void> => {
  await queryClient.invalidateQueries({
    exact: true,
    queryKey,
    refetchType: refetchActive ? "active" : "none",
  });
};

const refreshLoadedTrialPages = async (
  queryClient: QueryClient,
  idOfSimulation: string,
  options: OptionsOfLoadedTrialPageRefresh = {},
): Promise<void> => {
  const { queryKey } = queriesOfSimulation.trials(idOfSimulation);
  const query = queryClient.getQueryCache().find({ exact: true, queryKey });
  if (typeof query === "undefined") {
    return;
  }

  if (!query.isActive() || query.state.fetchStatus !== "idle") {
    await invalidateTrialHistory(
      queryClient,
      queryKey,
      options.refreshAllPages === true && query.isActive(),
    );
    return;
  }

  const originalData =
    queryClient.getQueryData<InfiniteData<ResponseOfTrialPage_Serialize, number>>(queryKey);
  if (
    typeof originalData === "undefined" ||
    originalData.pages.length === COUNT_OF_NO_TRIAL_PAGES
  ) {
    return;
  }

  const offsets = getOffsetsOfTrialPagesToRefresh(originalData, options.refreshAllPages === true);
  if (offsets.length === COUNT_OF_NO_TRIAL_PAGES) {
    return;
  }

  const refreshedPages = await fetchTrialPages(queryClient, idOfSimulation, offsets).catch(
    async (error: unknown) => {
      await invalidateTrialHistory(queryClient, queryKey, options.refreshAllPages === true);
      throw error;
    },
  );

  const latestQuery = queryClient.getQueryCache().find({ exact: true, queryKey });
  if (typeof latestQuery === "undefined" || !latestQuery.isActive()) {
    await invalidateTrialHistory(queryClient, queryKey, false);
    return;
  }
  if (latestQuery.state.fetchStatus !== "idle") {
    await invalidateTrialHistory(queryClient, queryKey, options.refreshAllPages === true);
    return;
  }

  replaceRefreshedTrialPages({
    originalData,
    queryClient,
    queryKey,
    refreshedPages,
  });
};

export { refreshLoadedTrialPages };
