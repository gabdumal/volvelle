import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type {
  MachineSettings,
  TrialSlotPreference,
} from "@/features/machine/data-access/schemas-of-machine-settings";

import { SectionOfPerformance } from "./section-of-performance";

const apiMocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  updateTrialSlotPreference: vi.fn(),
}));

vi.mock("@/features/machine/data-access/api-of-machine", () => ({
  apiOfMachine: {
    getSettings: apiMocks.getSettings,
    updateTrialSlotPreference: apiMocks.updateTrialSlotPreference,
  },
}));

const COUNT_OF_TRIAL_SLOTS = 16;
const COUNT_OF_PHYSICAL_CORES = 8;
const COUNT_OF_CUSTOM_TRIAL_SLOTS = 4;
const COUNT_OF_EXPECTED_CAPACITY_LABELS = 2;
const AVAILABLE_MEMORY_BYTES = "14500000000";
const TOTAL_MEMORY_BYTES = "32900000000";
const SETTINGS_OF_MACHINE: MachineSettings = {
  activeTrialSlotCapacity: COUNT_OF_TRIAL_SLOTS,
  capabilities: {
    architecture: "x86_64",
    availableMemoryBytes: AVAILABLE_MEMORY_BYTES,
    availableParallelism: COUNT_OF_TRIAL_SLOTS,
    cpuModel: "Test CPU",
    logicalProcessorCount: COUNT_OF_TRIAL_SLOTS,
    operatingSystem: "Test OS",
    physicalCoreCount: COUNT_OF_PHYSICAL_CORES,
    totalMemoryBytes: TOTAL_MEMORY_BYTES,
  },
  preference: { mode: "all_available" },
  trialSlotCapacityAfterRestart: COUNT_OF_TRIAL_SLOTS,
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
  it("shows read-only machine information and the active trial-slot allocation", async () => {
    apiMocks.getSettings.mockResolvedValue(SETTINGS_OF_MACHINE);

    renderSectionOfPerformance();

    expect(await screen.findByText("Test CPU")).toBeInTheDocument();
    expect(screen.getByText("Available parallelism")).toBeInTheDocument();
    expect(screen.getByText("Available memory at startup")).toBeInTheDocument();
    expect(screen.getByText("Test OS")).toBeInTheDocument();
    expect(screen.getByText("30.6 GiB")).toBeInTheDocument();
    expect(screen.getByText("13.5 GiB")).toBeInTheDocument();
    expect(screen.getByText("Current trial-slot capacity")).toBeInTheDocument();
    expect(screen.getByText("Saved trial-slot capacity after restart")).toBeInTheDocument();
    expect(screen.getAllByText("16 trial slots")).toHaveLength(COUNT_OF_EXPECTED_CAPACITY_LABELS);
    expect(screen.getByRole("radio", { name: /All available slots/u })).toBeChecked();
  });

  it("explains when memory admission prevents starting worker processes", async () => {
    apiMocks.getSettings.mockResolvedValue({
      ...SETTINGS_OF_MACHINE,
      activeTrialSlotCapacity: 0,
      trialSlotCapacityAfterRestart: 0,
    });

    renderSectionOfPerformance();

    await screen.findByText("Test CPU");
    expect(screen.getAllByText("0 trial slots")).toHaveLength(COUNT_OF_EXPECTED_CAPACITY_LABELS);
    expect(
      screen.getByText(/The current JVM memory budget leaves no trial execution slots/u),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/VOLVELLE_JVM_MAX_HEAP_MIB or free system memory/u),
    ).toBeInTheDocument();
  });

  it("saves a lower custom trial-slot preference without implying a live pool resize", async () => {
    apiMocks.getSettings.mockResolvedValue(SETTINGS_OF_MACHINE);
    apiMocks.updateTrialSlotPreference.mockImplementation((preference: TrialSlotPreference) => ({
      ...SETTINGS_OF_MACHINE,
      preference,
      trialSlotCapacityAfterRestart:
        preference.mode === "limited" ? preference.limit : COUNT_OF_TRIAL_SLOTS,
    }));

    renderSectionOfPerformance();

    await screen.findByText("Test CPU");
    fireEvent.click(screen.getByRole("radio", { name: /Custom limit/u }));
    fireEvent.change(screen.getByLabelText("Maximum concurrent trial slots"), {
      target: { value: String(COUNT_OF_CUSTOM_TRIAL_SLOTS) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(apiMocks.updateTrialSlotPreference).toHaveBeenCalledOnce();
    });
    expect(apiMocks.updateTrialSlotPreference.mock.calls[0]?.[0]).toEqual({
      limit: COUNT_OF_CUSTOM_TRIAL_SLOTS,
      mode: "limited",
    });
    expect(
      await screen.findByText(
        "Saved locally. Restart Volvelle for the saved trial-slot limit to take effect.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("16 trial slots")).toBeInTheDocument();
    expect(screen.getByText("4 trial slots")).toBeInTheDocument();
  });
});
