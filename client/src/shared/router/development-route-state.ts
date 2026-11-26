import { notFound } from "@tanstack/react-router";

import type { DevelopmentRouteState } from "@/app/development/route-state-overrides.types";
import type { RouteIdOfNavigableRoute } from "@/shared/router/route-id";

import { getRouteStateOverride } from "@/app/development/get-route-state-override";
import { CommandTransportError } from "@/shared/api/command-transport-error";

interface PropsOfApplyDevelopmentRouteState {
  abortController: AbortController;
  routeId: RouteIdOfNavigableRoute;
  routeState: DevelopmentRouteState | null;
}

interface PropsOfApplyDevelopmentRouteStateForNavigation {
  abortController: AbortController;
  preload: boolean;
  routeId: RouteIdOfNavigableRoute;
}

interface PropsOfLoaderForDevelopmentRouteState {
  abortController: AbortController;
  preload: boolean;
}

type LoaderOfDevelopmentRouteState = (
  props: PropsOfLoaderForDevelopmentRouteState,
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
const applyDevelopmentRouteState = async ({
  abortController,
  routeId,
  routeState,
}: PropsOfApplyDevelopmentRouteState): Promise<boolean> => {
  switch (routeState) {
    case null: {
      return false;
    }
    case "pending": {
      await waitForRouteAbort(abortController.signal);
      return true;
    }
    case "not-loaded": {
      throw new CommandTransportError(
        `load the resource for route "${routeId}"`,
        new Error("Simulated development resource loading failure."),
      );
    }
    case "not-found": {
      throw notFound({ routeId });
    }
    case "error": {
      throw new Error(`Simulated development route error for "${routeId}".`);
    }
    default: {
      const unhandledRouteState: never = routeState;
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
const applyDevelopmentRouteStateForNavigation = async ({
  abortController,
  preload,
  routeId,
}: PropsOfApplyDevelopmentRouteStateForNavigation): Promise<boolean> => {
  if (!import.meta.env.DEV || preload) {
    return false;
  }

  return await applyDevelopmentRouteState({
    abortController,
    routeId,
    routeState: getRouteStateOverride(routeId),
  });
};

const loaderForDevelopmentRouteState =
  (routeId: RouteIdOfNavigableRoute): LoaderOfDevelopmentRouteState =>
  async ({ abortController, preload }): Promise<null> => {
    await applyDevelopmentRouteStateForNavigation({ abortController, preload, routeId });
    return null;
  };

export {
  applyDevelopmentRouteState,
  applyDevelopmentRouteStateForNavigation,
  loaderForDevelopmentRouteState,
  waitForRouteAbort,
};
