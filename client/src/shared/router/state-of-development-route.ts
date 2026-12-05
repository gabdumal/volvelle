import type { IdOfNavigableRoute } from "@/shared/router/ids-of-routes";

/** Applies a development-only route state without introducing it into production navigation. */
const loaderForStateOfDevelopmentRoute =
  (idOfRoute: IdOfNavigableRoute) =>
  async ({ abortController, preload }: { abortController: AbortController; preload: boolean }) => {
    if (import.meta.env.DEV) {
      const { applyStateOfDevelopmentRouteForNavigation } =
        await import("@/shared/router/state-of-development-route.dev");

      await applyStateOfDevelopmentRouteForNavigation({ abortController, idOfRoute, preload });
    }

    return null;
  };

export { loaderForStateOfDevelopmentRoute };
