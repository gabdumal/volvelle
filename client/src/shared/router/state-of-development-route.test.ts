import { QueryClient } from "@tanstack/react-query";
import { isNotFound } from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { SCHEMAS_OF_DEVELOPMENT_QUERIES } from "@/app/composition/schemas-of-development-queries";
import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { ErrorFromCommandTransport } from "@/shared/api/error-from-command-transport";
import { initializeDevelopmentOverrides } from "@/shared/development/runtime-of-development-overrides";
import { classifyErrorOfEntityLoad } from "@/shared/lib/entity";
import { loadEntityWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";
import {
  applyStateOfDevelopmentRoute,
  applyStateOfDevelopmentRouteForNavigation,
  waitForRouteAbort,
} from "@/shared/router/state-of-development-route.dev";

const ID_OF_ROUTE_FOR_PROJECT_DETAIL = "/projects/$idOfProject" as const;

afterEach(() => {
  vi.unstubAllEnvs();
  initializeDevelopmentOverrides({
    configuration: null,
    isDevelopment: false,
    schemasOfQueries: SCHEMAS_OF_DEVELOPMENT_QUERIES,
  });
});

const initializeRouteScenario = (state: "pending" | "not-loaded" | "not-found" | "error"): void => {
  initializeDevelopmentOverrides({
    configuration: {
      activeScenario: "route-test",
      scenarios: {
        "route-test": {
          routes: { [ID_OF_ROUTE_FOR_PROJECT_DETAIL]: { state } },
        },
      },
    },
    isDevelopment: true,
    schemasOfQueries: SCHEMAS_OF_DEVELOPMENT_QUERIES,
  });
};

describe("development route state overrides", () => {
  it("loads the real entity instead of a scenario route state outside development builds", async () => {
    vi.stubEnv("DEV", false);
    initializeRouteScenario("pending");

    const queryClient = new QueryClient();
    const project = { id: "real-project", name: "Real project", notes: "" };
    const executeQuery = vi.fn(async () => await Promise.resolve(project));

    await expect(
      loadEntityWithDevelopmentState({
        abortController: new AbortController(),
        definitionOfEntity: DEFINITION_OF_PROJECT,
        idOfRoute: ID_OF_ROUTE_FOR_PROJECT_DETAIL,
        optionsOfQuery: { queryFn: executeQuery, queryKey: ["projects", "detail"] },
        preload: false,
        queryClient,
      }),
    ).resolves.toEqual(project);

    expect(executeQuery).toHaveBeenCalledOnce();
    queryClient.clear();
  });

  it("does not apply configured route states outside development builds", async () => {
    vi.stubEnv("DEV", false);
    initializeRouteScenario("pending");

    await expect(
      loaderForStateOfDevelopmentRoute(ID_OF_ROUTE_FOR_PROJECT_DETAIL)({
        abortController: new AbortController(),
        preload: false,
      }),
    ).resolves.toBeNull();
  });

  it("applies route scenarios through the guarded loader in development builds", async () => {
    initializeRouteScenario("not-found");

    const error = await loaderForStateOfDevelopmentRoute(ID_OF_ROUTE_FOR_PROJECT_DETAIL)({
      abortController: new AbortController(),
      preload: false,
    }).catch((cause: unknown) => cause);

    expect(isNotFound(error)).toBe(true);
  });

  it("does nothing for the normal null state", async () => {
    const wasPendingCancelled = await applyStateOfDevelopmentRoute({
      abortController: new AbortController(),
      idOfRoute: ID_OF_ROUTE_FOR_PROJECT_DETAIL,
      stateOfRoute: null,
    });

    expect(wasPendingCancelled).toBe(false);
  });

  it("throws a recognized resource loading error for the configured not-loaded state", async () => {
    const errorOfRoute = await applyStateOfDevelopmentRoute({
      abortController: new AbortController(),
      idOfRoute: ID_OF_ROUTE_FOR_PROJECT_DETAIL,
      stateOfRoute: "not-loaded",
    }).catch((error: unknown) => error);

    expect(errorOfRoute).toBeInstanceOf(ErrorFromCommandTransport);
    expect(errorOfRoute).toBeInstanceOf(Error);
    expect(classifyErrorOfEntityLoad(DEFINITION_OF_PROJECT, errorOfRoute)).toBe("load-error");

    if (errorOfRoute instanceof ErrorFromCommandTransport) {
      expect(errorOfRoute.message).toContain("Unable to load the resource");
      expect(errorOfRoute.originalError).toBeInstanceOf(Error);
    }
  });

  it("throws Router not-found control flow for the configured route", async () => {
    const error = await applyStateOfDevelopmentRoute({
      abortController: new AbortController(),
      idOfRoute: "/projects/$idOfProject",
      stateOfRoute: "not-found",
    }).catch((cause: unknown) => cause);

    expect(isNotFound(error)).toBe(true);

    if (isNotFound(error)) {
      expect(error.routeId).toBe("/projects/$idOfProject");
    }
  });

  it("throws a regular route error for the configured error state", async () => {
    const errorOfRoute = await applyStateOfDevelopmentRoute({
      abortController: new AbortController(),
      idOfRoute: ID_OF_ROUTE_FOR_PROJECT_DETAIL,
      stateOfRoute: "error",
    }).catch((error: unknown) => error);

    expect(errorOfRoute).toBeInstanceOf(Error);

    if (errorOfRoute instanceof Error) {
      expect(errorOfRoute.message).toBe(
        'Simulated development route error for "/projects/$idOfProject".',
      );
    }

    expect(isNotFound(errorOfRoute)).toBe(false);
  });

  it("holds a pending route until Router aborts its loader", async () => {
    const abortController = new AbortController();
    const pendingState = applyStateOfDevelopmentRoute({
      abortController,
      idOfRoute: ID_OF_ROUTE_FOR_PROJECT_DETAIL,
      stateOfRoute: "pending",
    });

    await expect(Promise.race([pendingState, Promise.resolve(false)])).resolves.toBe(false);

    abortController.abort();

    await expect(pendingState).resolves.toBe(true);
  });

  it("does not apply configured states during speculative preloads", async () => {
    initializeRouteScenario("pending");
    const abortController = new AbortController();
    const wasPendingCancelled = await applyStateOfDevelopmentRouteForNavigation({
      abortController,
      idOfRoute: ID_OF_ROUTE_FOR_PROJECT_DETAIL,
      preload: true,
    });

    expect(wasPendingCancelled).toBe(false);
  });

  it("reads the active scenario route override during foreground navigation", async () => {
    initializeRouteScenario("not-found");

    const error = await applyStateOfDevelopmentRouteForNavigation({
      abortController: new AbortController(),
      idOfRoute: ID_OF_ROUTE_FOR_PROJECT_DETAIL,
      preload: false,
    }).catch((cause: unknown) => cause);

    expect(isNotFound(error)).toBe(true);
  });

  it("keeps a scenario-pending route pending until the Router cancels navigation", async () => {
    initializeRouteScenario("pending");
    const abortController = new AbortController();
    const pendingNavigation = applyStateOfDevelopmentRouteForNavigation({
      abortController,
      idOfRoute: ID_OF_ROUTE_FOR_PROJECT_DETAIL,
      preload: false,
    });

    await expect(Promise.race([pendingNavigation, Promise.resolve(false)])).resolves.toBe(false);
    abortController.abort();
    await expect(pendingNavigation).resolves.toBe(true);
  });

  it("resolves when Router aborts a pending loader", async () => {
    const abortController = new AbortController();
    const gate = waitForRouteAbort(abortController.signal).then(() => "released");

    await expect(Promise.race([gate, Promise.resolve("pending")])).resolves.toBe("pending");

    abortController.abort();

    await expect(gate).resolves.toBe("released");
  });

  it("resolves immediately when the Router signal was already aborted", async () => {
    const abortController = new AbortController();
    abortController.abort();

    await waitForRouteAbort(abortController.signal);

    expect(abortController.signal.aborted).toBe(true);
  });
});
