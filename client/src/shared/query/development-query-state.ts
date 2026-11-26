import type {
  DevelopmentQueryState,
  QueryIdOfDevelopmentQuery,
} from "@/app/development/query-state-overrides.types";

import { getQueryStateOverride } from "@/app/development/get-query-state-override";

interface PropsOfApplyDevelopmentQueryState {
  queryId: QueryIdOfDevelopmentQuery;
  queryState: DevelopmentQueryState | null;
}

const applyDevelopmentQueryState = async ({
  queryId,
  queryState,
}: PropsOfApplyDevelopmentQueryState): Promise<void> => {
  switch (queryState) {
    case null: {
      return;
    }
    case "pending": {
      await new Promise<void>(() => {
        // Intentionally never resolve: the query remains pending and the API call is not started.
      });
      return;
    }
    default: {
      const unhandledQueryState: never = queryState;
      throw new Error("An unsupported development query state was configured.", {
        cause: { queryId, queryState: unhandledQueryState },
      });
    }
  }
};

const waitForDevelopmentQueryState = async (queryId: QueryIdOfDevelopmentQuery): Promise<void> => {
  if (!import.meta.env.DEV) {
    return;
  }

  await applyDevelopmentQueryState({
    queryId,
    queryState: getQueryStateOverride(queryId),
  });
};

export { applyDevelopmentQueryState, waitForDevelopmentQueryState };
