import type { RouteIdOfNavigableRoute } from "@/shared/router/route-id";

import { getRouteStateOverride } from "@/app/development/get-route-state-override";

interface PropsOfWaitForDevelopmentRouteState {
  abortController: AbortController;
  preload: boolean;
  routeId: RouteIdOfNavigableRoute;
}

interface PropsOfLoaderForDevelopmentRouteState {
  abortController: AbortController;
  preload: boolean;
}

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
 * Holds a route in the Router's loader-pending phase when a local development
 * override selects "pending". Resolves true only after Router aborts that load,
 * allowing callers with additional loader work to skip it.
 *
 * The override is deliberately applied in `loader` so the simulated wait exercises
 * the route's normal loader-pending branch and its configured pendingComponent.
 * Route guards and other real beforeLoad work remain independent of this test hook.
 */
const waitForDevelopmentRouteState = async ({
  abortController,
  preload,
  routeId,
}: PropsOfWaitForDevelopmentRouteState): Promise<boolean> => {
  if (!import.meta.env.DEV || preload || getRouteStateOverride(routeId) !== "pending") {
    return false;
  }

  await waitForRouteAbort(abortController.signal);
  return true;
};

type LoaderOfDevelopmentRouteState = (
  props: PropsOfLoaderForDevelopmentRouteState,
) => Promise<null>;

const loaderForDevelopmentRouteState =
  (routeId: RouteIdOfNavigableRoute): LoaderOfDevelopmentRouteState =>
  async ({ abortController, preload }): Promise<null> => {
    await waitForDevelopmentRouteState({ abortController, preload, routeId });
    return null;
  };

export { loaderForDevelopmentRouteState, waitForDevelopmentRouteState, waitForRouteAbort };
