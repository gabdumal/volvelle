import type {
  IdOfDevelopmentQuery,
  StateOfDevelopmentQuery,
} from "@/shared/development/types-of-query-state-overrides";

import { getOverrideOfQueryState } from "@/shared/development/get-override-of-query-state";

interface PropsOfApplyStateOfDevelopmentQuery {
  idOfQuery: IdOfDevelopmentQuery;
  stateOfQuery: StateOfDevelopmentQuery | null;
}

const applyStateOfDevelopmentQuery = async ({
  idOfQuery,
  stateOfQuery,
}: PropsOfApplyStateOfDevelopmentQuery): Promise<void> => {
  switch (stateOfQuery) {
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
      const unhandledStateOfQuery: never = stateOfQuery;
      throw new Error("An unsupported development query state was configured.", {
        cause: { idOfQuery, stateOfQuery: unhandledStateOfQuery },
      });
    }
  }
};

const waitForStateOfDevelopmentQuery = async (idOfQuery: IdOfDevelopmentQuery): Promise<void> => {
  if (!import.meta.env.DEV) {
    return;
  }

  await applyStateOfDevelopmentQuery({
    idOfQuery,
    stateOfQuery: getOverrideOfQueryState(idOfQuery),
  });
};

export { applyStateOfDevelopmentQuery, waitForStateOfDevelopmentQuery };
