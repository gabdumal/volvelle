import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { ResponseOfSimulationQueueStatus_Serialize } from "@/shared/api/generated/simulations/commands";

import { EVENT_OF_MACHINE_RESOURCE_USAGE } from "@/shared/api/events";

import { SectionOfUsage } from "./section-of-usage";

const { listenMock } = vi.hoisted(() => ({
  listenMock: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: listenMock,
}));

type HandlerOfMachineResourceUsage = (event: { payload: unknown }) => void;

const BYTES_PER_GIBIBYTE = 1_073_741_824;
const COUNT_OF_EXPECTED_LISTENERS = 1;
const GIBIBYTES_OF_AVAILABLE_MEMORY = 14;
const GIBIBYTES_OF_TOTAL_MEMORY = 32;
const GIBIBYTES_OF_USED_MEMORY = 18;
const USAGE_OF_MACHINE_RESOURCES = {
  availableMemoryBytes: GIBIBYTES_OF_AVAILABLE_MEMORY * BYTES_PER_GIBIBYTE,
  cpuUsagePercent: 42,
  totalMemoryBytes: GIBIBYTES_OF_TOTAL_MEMORY * BYTES_PER_GIBIBYTE,
  usedMemoryBytes: GIBIBYTES_OF_USED_MEMORY * BYTES_PER_GIBIBYTE,
};
const STATUS_OF_SIMULATION_QUEUE: ResponseOfSimulationQueueStatus_Serialize = {
  countOfLeasedWorkers: 6,
  countOfQueuedSimulations: 0,
  idOfActiveSimulation: "simulation-1",
  workerPoolCapacity: 16,
};

const renderSection = () =>
  render(
    <SectionOfUsage
      onRetry={vi.fn<() => Promise<void>>()}
      stateOfQueueStatus={{ data: STATUS_OF_SIMULATION_QUEUE, kind: "data" }}
    />,
  );

afterEach(() => {
  vi.clearAllMocks();
});

describe("SectionOfUsage", () => {
  it("renders system resource and worker utilization from the event and queue status", async () => {
    const handlerOfMachineResourceUsage = {
      current: null as HandlerOfMachineResourceUsage | null,
    };
    const unlisten = vi.fn<() => void>();
    listenMock.mockImplementation(
      async (_event: string, handler: HandlerOfMachineResourceUsage) => {
        handlerOfMachineResourceUsage.current = handler;
        return await Promise.resolve(unlisten);
      },
    );

    renderSection();

    await waitFor(() => {
      expect(listenMock).toHaveBeenCalledTimes(COUNT_OF_EXPECTED_LISTENERS);
      expect(handlerOfMachineResourceUsage.current).not.toBeNull();
    });
    expect(listenMock).toHaveBeenCalledWith(EVENT_OF_MACHINE_RESOURCE_USAGE, expect.any(Function));

    act(() => {
      const handler = handlerOfMachineResourceUsage.current;
      if (handler !== null) {
        handler({ payload: USAGE_OF_MACHINE_RESOURCES });
      }
    });

    expect(await screen.findByText("System CPU")).toBeInTheDocument();
    expect(screen.getByText("42%")).toBeInTheDocument();
    expect(screen.getByText("System memory")).toBeInTheDocument();
    expect(screen.getByText("18.0 / 32.0 GiB")).toBeInTheDocument();
    expect(screen.getByText("Simulation workers")).toBeInTheDocument();
    expect(screen.getByText("6 / 16")).toBeInTheDocument();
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

    const { unmount } = renderSection();

    await waitFor(() => {
      expect(listenMock).toHaveBeenCalledTimes(COUNT_OF_EXPECTED_LISTENERS);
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

  it("releases its resource listener when unmounted", async () => {
    const unlisten = vi.fn<() => void>();
    listenMock.mockResolvedValue(unlisten);

    const { unmount } = renderSection();

    await waitFor(() => {
      expect(listenMock).toHaveBeenCalledTimes(COUNT_OF_EXPECTED_LISTENERS);
    });

    unmount();

    await waitFor(() => {
      expect(unlisten).toHaveBeenCalledOnce();
    });
  });
});
