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

const COUNT_OF_LEASED_TRIAL_SLOTS = 6;
const COUNT_OF_QUEUED_SIMULATIONS = 0;
const COUNT_OF_TRIAL_SLOT_CAPACITY = 16;
const CPU_USAGE_PERCENT = 42;
const COUNT_OF_EXPECTED_LISTENERS = 1;
const COUNT_OF_EXPECTED_RETRY_LISTENERS = 2;
const LABEL_OF_PENDING_SYSTEM_RESOURCE_USAGE = "Collecting system resource usage…";
const ONE_BYTE = 1n;
const INVALID_CPU_USAGE_PERCENT = 101;
const AVAILABLE_MEMORY_BYTES = "14500000000";
const TOTAL_MEMORY_BYTES = "32900000000";
const USED_MEMORY_BYTES = "18400000000";
const USAGE_OF_MACHINE_RESOURCES = {
  availableMemoryBytes: AVAILABLE_MEMORY_BYTES,
  cpuUsagePercent: CPU_USAGE_PERCENT,
  effectiveTrialSlotCapacity: COUNT_OF_TRIAL_SLOT_CAPACITY,
  maximumTrialSlotCapacity: COUNT_OF_TRIAL_SLOT_CAPACITY,
  totalMemoryBytes: TOTAL_MEMORY_BYTES,
  usedMemoryBytes: USED_MEMORY_BYTES,
};
const STATUS_OF_SIMULATION_QUEUE: ResponseOfSimulationQueueStatus_Serialize = {
  countOfLeasedTrialSlots: COUNT_OF_LEASED_TRIAL_SLOTS,
  countOfQueuedSimulations: COUNT_OF_QUEUED_SIMULATIONS,
  idOfActiveSimulation: "simulation-1",
  trialSlotCapacity: COUNT_OF_TRIAL_SLOT_CAPACITY,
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
  it("renders system resource and trial-slot utilization from the event and queue status", async () => {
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
    expect(screen.getByRole("status")).toHaveTextContent(LABEL_OF_PENDING_SYSTEM_RESOURCE_USAGE);
    expect(
      screen.getByText(LABEL_OF_PENDING_SYSTEM_RESOURCE_USAGE, {
        selector: 'span[aria-hidden="true"]',
      }),
    ).toBeVisible();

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
    expect(screen.getByText("17.1 / 30.6 GiB")).toBeInTheDocument();
    expect(screen.getByText("Trial execution slots")).toBeInTheDocument();
    expect(screen.getByText("6 / 16")).toBeInTheDocument();
    expect(screen.queryByText(/Memory pressure is temporarily limiting/u)).not.toBeInTheDocument();
  });

  it("explains when memory pressure temporarily reduces the trial admission limit", async () => {
    const handlerOfMachineResourceUsage = {
      current: null as HandlerOfMachineResourceUsage | null,
    };
    listenMock.mockImplementation(
      async (_event: string, handler: HandlerOfMachineResourceUsage) => {
        handlerOfMachineResourceUsage.current = handler;
        return await Promise.resolve(vi.fn());
      },
    );

    renderSection();
    await waitFor(() => {
      expect(handlerOfMachineResourceUsage.current).not.toBeNull();
    });

    act(() => {
      handlerOfMachineResourceUsage.current?.({
        payload: {
          ...USAGE_OF_MACHINE_RESOURCES,
          effectiveTrialSlotCapacity: 2,
        },
      });
    });

    expect(
      await screen.findByText(
        "Memory pressure is temporarily limiting new Trials to 2 of 16 slots. Running trials will finish normally.",
      ),
    ).toBeInTheDocument();
  });

  it("shows a retryable error when the resource event listener cannot be registered", async () => {
    const handlerOfMachineResourceUsage = {
      current: null as HandlerOfMachineResourceUsage | null,
    };
    const unlisten = vi.fn<() => void>();
    listenMock
      .mockRejectedValueOnce(new Error("The event listener could not be registered."))
      .mockImplementationOnce(async (_event: string, handler: HandlerOfMachineResourceUsage) => {
        handlerOfMachineResourceUsage.current = handler;
        return await Promise.resolve(unlisten);
      });

    renderSection();

    expect(
      await screen.findByRole("heading", {
        name: "System resource usage unavailable",
      }),
    ).toBeInTheDocument();

    await act(async () => {
      screen.getByRole("button", { name: "Try again" }).click();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(listenMock).toHaveBeenCalledTimes(COUNT_OF_EXPECTED_RETRY_LISTENERS);
      expect(handlerOfMachineResourceUsage.current).not.toBeNull();
    });

    act(() => {
      const handler = handlerOfMachineResourceUsage.current;
      if (handler !== null) {
        handler({ payload: USAGE_OF_MACHINE_RESOURCES });
      }
    });

    expect(await screen.findByText("System CPU")).toBeInTheDocument();
  });

  it("shows an initial retryable error when the first resource event is invalid", async () => {
    const handlerOfMachineResourceUsage = {
      current: null as HandlerOfMachineResourceUsage | null,
    };
    listenMock.mockImplementation(
      async (_event: string, handler: HandlerOfMachineResourceUsage) => {
        handlerOfMachineResourceUsage.current = handler;
        return await Promise.resolve(vi.fn<() => void>());
      },
    );

    renderSection();
    await waitFor(() => {
      expect(handlerOfMachineResourceUsage.current).not.toBeNull();
    });

    act(() => {
      const handler = handlerOfMachineResourceUsage.current;
      if (handler !== null) {
        handler({
          payload: {
            ...USAGE_OF_MACHINE_RESOURCES,
            cpuUsagePercent: INVALID_CPU_USAGE_PERCENT,
          },
        });
      }
    });

    expect(
      await screen.findByRole("heading", {
        name: "System resource usage unavailable",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("keeps the last resource sample visible and warns when a later event is invalid", async () => {
    const handlerOfMachineResourceUsage = {
      current: null as HandlerOfMachineResourceUsage | null,
    };
    listenMock.mockImplementation(
      async (_event: string, handler: HandlerOfMachineResourceUsage) => {
        handlerOfMachineResourceUsage.current = handler;
        return await Promise.resolve(vi.fn<() => void>());
      },
    );

    renderSection();

    await waitFor(() => {
      expect(handlerOfMachineResourceUsage.current).not.toBeNull();
    });

    act(() => {
      const handler = handlerOfMachineResourceUsage.current;
      if (handler !== null) {
        handler({ payload: USAGE_OF_MACHINE_RESOURCES });
      }
    });
    expect(await screen.findByText("42%")).toBeInTheDocument();

    act(() => {
      const handler = handlerOfMachineResourceUsage.current;
      if (handler !== null) {
        handler({
          payload: {
            ...USAGE_OF_MACHINE_RESOURCES,
            availableMemoryBytes: String(
              BigInt(USAGE_OF_MACHINE_RESOURCES.availableMemoryBytes) - ONE_BYTE,
            ),
          },
        });
      }
    });

    expect(screen.getByText("Showing previously loaded information")).toBeInTheDocument();
    expect(screen.getByText("42%")).toBeInTheDocument();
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
