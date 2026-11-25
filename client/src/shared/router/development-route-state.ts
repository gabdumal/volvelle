import type { RouteIdOfDevelopmentRoute } from "@/app/development/route-state-overrides.types";

import { getRouteStateOverride } from "@/app/development/route-state-overrides";

interface PropsOfWaitForDevelopmentRouteState {
  abortController: AbortController;
  preload: boolean;
  routeId: RouteIdOfDevelopmentRoute;
}

interface PropsOfBeforeLoadForDevelopmentRouteState {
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

const waitForDevelopmentRouteState = async ({
  abortController,
  preload,
  routeId,
}: PropsOfWaitForDevelopmentRouteState): Promise<void> => {
  if (!import.meta.env.DEV || preload || getRouteStateOverride(routeId) !== "pending") {
    return;
  }

  // A pending override must not hold speculative hover/focus preloads.
  // Foreground navigation waits until Router cancels this loader invocation.
  await waitForRouteAbort(abortController.signal);
};

type BeforeLoadHandlerOfDevelopmentRouteState = (
  props: PropsOfBeforeLoadForDevelopmentRouteState,
) => Promise<void>;

const beforeLoadForDevelopmentRouteState =
  (routeId: RouteIdOfDevelopmentRoute): BeforeLoadHandlerOfDevelopmentRouteState =>
  async ({
    abortController,
    preload,
  }: PropsOfBeforeLoadForDevelopmentRouteState): Promise<void> => {
    await waitForDevelopmentRouteState({ abortController, preload, routeId });
  };

export { beforeLoadForDevelopmentRouteState, waitForDevelopmentRouteState, waitForRouteAbort };
