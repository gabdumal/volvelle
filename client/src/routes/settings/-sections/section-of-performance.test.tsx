import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type {
  MachineSettings,
  SimulationWorkerPreference,
} from "@/features/machine/data-access/schemas-of-machine-settings";

import { SectionOfPerformance } from "./section-of-performance";

const apiMocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  updateSimulationWorkerPreference: vi.fn(),
}));

vi.mock("@/features/machine/data-access/api-of-machine", () => ({
  apiOfMachine: {
    getSettings: apiMocks.getSettings,
    updateSimulationWorkerPreference: apiMocks.updateSimulationWorkerPreference,
  },
}));

const COUNT_OF_WORKERS = 16;
const COUNT_OF_PHYSICAL_CORES = 8;
const COUNT_OF_CUSTOM_WORKERS = 4;
const COUNT_OF_EXPECTED_CAPACITY_LABELS = 2;
const AVAILABLE_MEMORY_BYTES = "14500000000";
const TOTAL_MEMORY_BYTES = "32900000000";
const SETTINGS_OF_MACHINE: MachineSettings = {
  activeWorkerCapacity: COUNT_OF_WORKERS,
  capabilities: {
    architecture: "x86_64",
    availableMemoryBytes: AVAILABLE_MEMORY_BYTES,
    availableParallelism: COUNT_OF_WORKERS,
    cpuModel: "Test CPU",
    logicalProcessorCount: COUNT_OF_WORKERS,
    operatingSystem: "Test OS",
    physicalCoreCount: COUNT_OF_PHYSICAL_CORES,
    totalMemoryBytes: TOTAL_MEMORY_BYTES,
  },
  preference: { mode: "all_available" },
  workerCapacityAfterRestart: COUNT_OF_WORKERS,
};

const renderSectionOfPerformance = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <SectionOfPerformance />
    </QueryClientProvider>,
  );
};

afterEach(() => {
  vi.clearAllMocks();
});

describe("SectionOfPerformance", () => {
  it("shows read-only machine information and the active worker allocation", async () => {
    apiMocks.getSettings.mockResolvedValue(SETTINGS_OF_MACHINE);

    renderSectionOfPerformance();

    expect(await screen.findByText("Test CPU")).toBeInTheDocument();
    expect(screen.getByText("Available parallelism")).toBeInTheDocument();
    expect(screen.getByText("Available memory at startup")).toBeInTheDocument();
    expect(screen.getByText("Test OS")).toBeInTheDocument();
    expect(screen.getByText("30.6 GiB")).toBeInTheDocument();
    expect(screen.getByText("13.5 GiB")).toBeInTheDocument();
    expect(screen.getByText("Current Trial-slot capacity")).toBeInTheDocument();
    expect(screen.getByText("Saved Trial-slot capacity after restart")).toBeInTheDocument();
    expect(screen.getAllByText("16 Trial slots")).toHaveLength(COUNT_OF_EXPECTED_CAPACITY_LABELS);
    expect(screen.getByRole("radio", { name: /All available slots/u })).toBeChecked();
  });

  it("explains when memory admission prevents starting worker processes", async () => {
    apiMocks.getSettings.mockResolvedValue({
      ...SETTINGS_OF_MACHINE,
      activeWorkerCapacity: 0,
      workerCapacityAfterRestart: 0,
    });

    renderSectionOfPerformance();

    await screen.findByText("Test CPU");
    expect(screen.getAllByText("0 Trial slots")).toHaveLength(COUNT_OF_EXPECTED_CAPACITY_LABELS);
    expect(
      screen.getByText(/The current JVM memory budget leaves no Trial execution slots/u),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/VOLVELLE_JVM_MAX_HEAP_MIB or free system memory/u),
    ).toBeInTheDocument();
  });

  it("saves a lower custom worker preference without implying a live pool resize", async () => {
    apiMocks.getSettings.mockResolvedValue(SETTINGS_OF_MACHINE);
    apiMocks.updateSimulationWorkerPreference.mockImplementation(
      (preference: SimulationWorkerPreference) => ({
        ...SETTINGS_OF_MACHINE,
        preference,
        workerCapacityAfterRestart:
          preference.mode === "limited" ? preference.limit : COUNT_OF_WORKERS,
      }),
    );

    renderSectionOfPerformance();

    await screen.findByText("Test CPU");
    fireEvent.click(screen.getByRole("radio", { name: /Custom limit/u }));
    fireEvent.change(screen.getByLabelText("Maximum concurrent Trial slots"), {
      target: { value: String(COUNT_OF_CUSTOM_WORKERS) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(apiMocks.updateSimulationWorkerPreference).toHaveBeenCalledOnce();
    });
    expect(apiMocks.updateSimulationWorkerPreference.mock.calls[0]?.[0]).toEqual({
      limit: COUNT_OF_CUSTOM_WORKERS,
      mode: "limited",
    });
    expect(
      await screen.findByText(
        "Saved locally. Restart Volvelle for the saved Trial-slot limit to take effect.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("16 Trial slots")).toBeInTheDocument();
    expect(screen.getByText("4 Trial slots")).toBeInTheDocument();
  });
});
