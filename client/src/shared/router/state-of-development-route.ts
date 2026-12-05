import { notFound } from "@tanstack/react-router";

import { ErrorFromCommandTransport } from "@/shared/api/error-from-command-transport";
import {
  type StateOfDevelopmentRoute,
  isIdOfDevelopmentRoute,
} from "@/shared/development/registry-of-development-routes";
import { getRuntimeOfDevelopmentOverrides } from "@/shared/development/runtime-of-development-overrides";
import {
  type IdOfNavigableRoute,
  normalizeIdOfNavigableRoute,
} from "@/shared/router/ids-of-routes";

interface PropsOfApplyStateOfDevelopmentRoute {
  abortController: AbortController;
  idOfRoute: IdOfNavigableRoute;
  stateOfRoute: StateOfDevelopmentRoute | null;
}

interface PropsOfApplyStateOfDevelopmentRouteForNavigation {
  abortController: AbortController;
  idOfRoute: IdOfNavigableRoute;
  preload: boolean;
}

interface PropsOfLoaderForStateOfDevelopmentRoute {
  abortController: AbortController;
  preload: boolean;
}

type LoaderOfStateOfDevelopmentRoute = (
  props: PropsOfLoaderForStateOfDevelopmentRoute,
) => Promise<null>;

const waitForRouteAbort = async (signal: AbortSignal): Promise<void> => {
  await new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }

    const handleAbort = (): void => {
      signal.removeEventListener("abort", handleAbort);
      resolve();
    };

    signal.addEventListener("abort", handleAbort, { once: true });

    // Recheck after registering to cover an abort between the first check and listener setup.
    // oxlint-disable-next-line typescript/no-unnecessary-condition
    if (signal.aborted) {
      handleAbort();
    }
  });
};

/**
 * Applies one local development override through TanStack Router's real loader lifecycle.
 * Returns true only when a simulated pending load was cancelled by Router; callers with
 * additional loader work must then exit without starting that work.
 */
const applyStateOfDevelopmentRoute = async ({
  abortController,
  idOfRoute,
  stateOfRoute,
}: PropsOfApplyStateOfDevelopmentRoute): Promise<boolean> => {
  switch (stateOfRoute) {
    case null: {
      return false;
    }
    case "pending": {
      await waitForRouteAbort(abortController.signal);
      return true;
    }
    case "not-loaded": {
      throw new ErrorFromCommandTransport(
        `load the resource for route "${idOfRoute}"`,
        new Error("Simulated development resource loading failure."),
      );
    }
    case "not-found": {
      throw notFound({ routeId: idOfRoute });
    }
    case "error": {
      throw new Error(`Simulated development route error for "${idOfRoute}".`);
    }
    default: {
      const unhandledRouteState: never = stateOfRoute;
      throw new Error("An unsupported development route state was configured.", {
        cause: unhandledRouteState,
      });
    }
  }
};

/**
 * Skips speculative preloads and applies the configured state only to foreground
 * navigation. Not-loaded throws a recognized transport error, not-found uses Router control flow,
 * and pending waits for abort.
 */
const applyStateOfDevelopmentRouteForNavigation = async ({
  abortController,
  idOfRoute,
  preload,
}: PropsOfApplyStateOfDevelopmentRouteForNavigation): Promise<boolean> => {
  if (preload) {
    return false;
  }

  const idOfCanonicalRoute = normalizeIdOfNavigableRoute(idOfRoute);

  if (!isIdOfDevelopmentRoute(idOfCanonicalRoute)) {
    throw new Error(`The route identifier "${idOfCanonicalRoute}" is not registered.`);
  }

  return await applyStateOfDevelopmentRoute({
    abortController,
    idOfRoute,
    stateOfRoute:
      getRuntimeOfDevelopmentOverrides().getOverrideOfRoute(idOfCanonicalRoute)?.state ?? null,
  });
};

const loaderForStateOfDevelopmentRoute =
  (idOfRoute: IdOfNavigableRoute): LoaderOfStateOfDevelopmentRoute =>
  async ({ abortController, preload }): Promise<null> => {
    await applyStateOfDevelopmentRouteForNavigation({ abortController, idOfRoute, preload });
    return null;
  };

export {
  applyStateOfDevelopmentRoute,
  applyStateOfDevelopmentRouteForNavigation,
  loaderForStateOfDevelopmentRoute,
  waitForRouteAbort,
};
