import { isNotFound } from "@tanstack/react-router";
import { describe, expect, it } from "vite-plus/test";

import { DEFINITION_OF_PROJECT } from "@/features/projects/project.definition";
import { CommandTransportError } from "@/shared/api/command-transport-error";
import { classifyErrorOfEntityLoad } from "@/shared/lib/entity";
import {
  applyDevelopmentRouteState,
  applyDevelopmentRouteStateForNavigation,
  waitForRouteAbort,
} from "@/shared/router/development-route-state";

const ROUTE_ID_OF_PROJECT_DETAIL = "/projects/$idOfProject" as const;

describe("development route state overrides", () => {
  it("does nothing for the normal null state", async () => {
    const wasPendingCancelled = await applyDevelopmentRouteState({
      abortController: new AbortController(),
      routeId: ROUTE_ID_OF_PROJECT_DETAIL,
      routeState: null,
    });

    expect(wasPendingCancelled).toBe(false);
  });

  it("throws a recognized resource loading error for the configured not-loaded state", async () => {
    const routeError = await applyDevelopmentRouteState({
      abortController: new AbortController(),
      routeId: ROUTE_ID_OF_PROJECT_DETAIL,
      routeState: "not-loaded",
    }).catch((error: unknown) => error);

    expect(routeError).toBeInstanceOf(CommandTransportError);
    expect(routeError).toBeInstanceOf(Error);
    expect(classifyErrorOfEntityLoad(DEFINITION_OF_PROJECT, routeError)).toBe("load-error");

    if (routeError instanceof CommandTransportError) {
      expect(routeError.message).toContain("Unable to load the resource");
      expect(routeError.originalError).toBeInstanceOf(Error);
    }
  });

  it("throws Router not-found control flow for the configured route", async () => {
    const error = await applyDevelopmentRouteState({
      abortController: new AbortController(),
      routeId: "/projects/$idOfProject",
      routeState: "not-found",
    }).catch((cause: unknown) => cause);

    expect(isNotFound(error)).toBe(true);

    if (isNotFound(error)) {
      expect(error.routeId).toBe("/projects/$idOfProject");
    }
  });

  it("throws a regular route error for the configured error state", async () => {
    const routeError = await applyDevelopmentRouteState({
      abortController: new AbortController(),
      routeId: ROUTE_ID_OF_PROJECT_DETAIL,
      routeState: "error",
    }).catch((error: unknown) => error);

    expect(routeError).toBeInstanceOf(Error);

    if (routeError instanceof Error) {
      expect(routeError.message).toBe(
        'Simulated development route error for "/projects/$idOfProject".',
      );
    }

    expect(isNotFound(routeError)).toBe(false);
  });

  it("holds a pending route until Router aborts its loader", async () => {
    const abortController = new AbortController();
    const pendingState = applyDevelopmentRouteState({
      abortController,
      routeId: ROUTE_ID_OF_PROJECT_DETAIL,
      routeState: "pending",
    });

    await expect(Promise.race([pendingState, Promise.resolve(false)])).resolves.toBe(false);

    abortController.abort();

    await expect(pendingState).resolves.toBe(true);
  });

  it("does not apply configured states during speculative preloads", async () => {
    const abortController = new AbortController();
    const wasPendingCancelled = await applyDevelopmentRouteStateForNavigation({
      abortController,
      preload: true,
      routeId: ROUTE_ID_OF_PROJECT_DETAIL,
    });

    expect(wasPendingCancelled).toBe(false);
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
