import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ProviderForSimulationDataChanges } from "@/app/composition/provider-for-simulation-data-changes";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import {
  EVENT_OF_SIMULATION_DATA_CHANGED,
  type EventOfSimulationDataChanged,
} from "@/shared/api/events";

const { listenMock } = vi.hoisted(() => ({
  listenMock: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: listenMock,
}));

type HandlerOfSimulationDataChanged = (event: { payload: EventOfSimulationDataChanged }) => void;

const COUNT_OF_GLOBAL_EVENT_LISTENERS = 1;

const queryClients: QueryClient[] = [];

const renderProvider = (queryClient = new QueryClient()) => {
  queryClients.push(queryClient);

  const view = render(
    <QueryClientProvider client={queryClient}>
      <ProviderForSimulationDataChanges>
        <div>Application content</div>
      </ProviderForSimulationDataChanges>
    </QueryClientProvider>,
  );

  return { queryClient, ...view };
};

afterEach(() => {
  for (const queryClient of queryClients) {
    queryClient.clear();
  }
  queryClients.length = 0;
  vi.clearAllMocks();
});

describe("ProviderForSimulationDataChanges", () => {
  it("registers one global listener and releases it when the provider unmounts", async () => {
    const unlisten = vi.fn<() => void>();
    listenMock.mockResolvedValue(unlisten);

    const { unmount } = renderProvider();

    await waitFor(() => {
      expect(listenMock).toHaveBeenCalledTimes(COUNT_OF_GLOBAL_EVENT_LISTENERS);
    });
    expect(listenMock).toHaveBeenCalledWith(EVENT_OF_SIMULATION_DATA_CHANGED, expect.any(Function));

    unmount();

    await waitFor(() => {
      expect(unlisten).toHaveBeenCalledOnce();
    });
  });

  it("reconciles cached simulation queries after the event listener becomes ready", async () => {
    const unlisten = vi.fn<() => void>();
    listenMock.mockResolvedValue(unlisten);
    const queryClient = new QueryClient();
    queryClient.setQueryData(keysOfSimulation.queue(), []);
    queryClient.setQueryData(keysOfSimulation.queueStatus(), {});
    queryClient.setQueryData(keysOfSimulation.detail("simulation-1"), {});
    queryClient.setQueryData(keysOfSimulation.summary("simulation-1"), {});
    queryClient.setQueryData(keysOfSimulation.trials("simulation-1"), []);

    const { unmount } = renderProvider(queryClient);

    await waitFor(() => {
      expect(queryClient.getQueryState(keysOfSimulation.queue())?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(keysOfSimulation.queueStatus())?.isInvalidated).toBe(true);
      expect(
        queryClient.getQueryState(keysOfSimulation.detail("simulation-1"))?.isInvalidated,
      ).toBe(true);
      expect(
        queryClient.getQueryState(keysOfSimulation.summary("simulation-1"))?.isInvalidated,
      ).toBe(true);
      expect(
        queryClient.getQueryState(keysOfSimulation.trials("simulation-1"))?.isInvalidated,
      ).toBe(true);
    });

    unmount();
  });

  it("routes event payloads into scoped query invalidation", async () => {
    const unlisten = vi.fn<() => void>();
    const handlerOfSimulationDataChanged = {
      current: null as HandlerOfSimulationDataChanged | null,
    };
    listenMock.mockImplementation(
      async (_event: string, handler: HandlerOfSimulationDataChanged) => {
        handlerOfSimulationDataChanged.current = handler;
        return await Promise.resolve(unlisten);
      },
    );

    const { queryClient, unmount } = renderProvider();
    queryClient.setQueryData(keysOfSimulation.queue(), []);
    queryClient.setQueryData(keysOfSimulation.queueStatus(), {});
    queryClient.setQueryData(keysOfSimulation.detail("simulation-1"), {});

    await waitFor(() => {
      expect(handlerOfSimulationDataChanged.current).not.toBeNull();
      expect(
        queryClient.getQueryState(keysOfSimulation.detail("simulation-1"))?.isInvalidated,
      ).toBe(true);
    });

    // Clear the listener-startup reconciliation before testing a queue-only event.
    queryClient.setQueryData(keysOfSimulation.queue(), []);
    queryClient.setQueryData(keysOfSimulation.queueStatus(), {});
    queryClient.setQueryData(keysOfSimulation.detail("simulation-1"), {});

    act(() => {
      const handler = handlerOfSimulationDataChanged.current;
      if (handler !== null) {
        handler({ payload: { scopes: ["queue"] } });
      }
    });

    await waitFor(() => {
      expect(queryClient.getQueryState(keysOfSimulation.queue())?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(keysOfSimulation.queueStatus())?.isInvalidated).toBe(true);
    });
    expect(queryClient.getQueryState(keysOfSimulation.detail("simulation-1"))?.isInvalidated).toBe(
      false,
    );

    unmount();
  });

  it("releases the listener when registration resolves after unmount", async () => {
    const unlisten = vi.fn<() => void>();
    const registration = {
      resolve: null as ((unlisten: () => void) => void) | null,
    };
    listenMock.mockImplementation(
      async () =>
        await new Promise<() => void>((resolve) => {
          registration.resolve = resolve;
        }),
    );

    const { unmount } = renderProvider();

    await waitFor(() => {
      expect(listenMock).toHaveBeenCalledTimes(COUNT_OF_GLOBAL_EVENT_LISTENERS);
    });

    unmount();

    await act(async () => {
      const resolveRegistration = registration.resolve;
      if (resolveRegistration !== null) {
        resolveRegistration(unlisten);
      }
      await Promise.resolve();
    });

    expect(unlisten).toHaveBeenCalledOnce();
  });
});
