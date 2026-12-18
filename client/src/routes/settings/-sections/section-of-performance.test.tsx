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

const COUNT_OF_AVAILABLE_PARALLELISM = 8;
const COUNT_OF_EXPECTED_CONCURRENCY_LABELS = 2;
const COUNT_OF_PHYSICAL_CORES = 8;
const COUNT_OF_CUSTOM_TRIAL_SLOTS = 4;
const COUNT_OF_ESTIMATED_MEMORY_SUPPORTED_SLOTS = 10;
const COUNT_OF_TRIAL_SLOTS = COUNT_OF_AVAILABLE_PARALLELISM;
const AVAILABLE_MEMORY_BYTES = "14500000000";
const TOTAL_MEMORY_BYTES = "32900000000";
const SETTINGS_OF_MACHINE: MachineSettings = {
  activeTrialSlotCapacity: COUNT_OF_TRIAL_SLOTS,
  capabilities: {
    architecture: "x86_64",
    availableMemoryBytes: AVAILABLE_MEMORY_BYTES,
    availableParallelism: COUNT_OF_AVAILABLE_PARALLELISM,
    cpuModel: "Test CPU",
    logicalProcessorCount: COUNT_OF_AVAILABLE_PARALLELISM,
    operatingSystem: "Test OS",
    physicalCoreCount: COUNT_OF_PHYSICAL_CORES,
    totalMemoryBytes: TOTAL_MEMORY_BYTES,
  },
  memoryAdmission: {
    availableMemoryAtStartBytes: AVAILABLE_MEMORY_BYTES,
    effectiveMemoryLimitBytes: TOTAL_MEMORY_BYTES,
    estimatedJvmMemoryBytes: "2415919104",
    maximumHeapBytes: "1610612736",
    maximumTrialSlotCapacityByMemory: COUNT_OF_ESTIMATED_MEMORY_SUPPORTED_SLOTS,
    nativeOverheadBytes: "805306368",
    perTrialSlotMemoryBudgetBytes: "2415919104",
    sourceOfHeapConfiguration: "default",
    sourceOfMemoryLimit: "cgroup",
    systemApplicationReserveBytes: "1645000000",
    usableMemoryBudgetBytes: "12855000000",
  },
  preference: { mode: "all_available" },
  trialSlotCapacityAfterRestart: COUNT_OF_AVAILABLE_PARALLELISM,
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
  it("shows the user-selectable concurrency ceiling and hardware information", async () => {
    apiMocks.getSettings.mockResolvedValue(SETTINGS_OF_MACHINE);

    renderSectionOfPerformance();

    expect(await screen.findByText("Test CPU")).toBeInTheDocument();
    expect(screen.getByText("Available parallelism")).toBeInTheDocument();
    expect(screen.getByText("Available memory at startup")).toBeInTheDocument();
    expect(screen.getByText("Test OS")).toBeInTheDocument();
    expect(screen.getByText("30.6 GiB")).toBeInTheDocument();
    expect(screen.getByText("13.5 GiB")).toBeInTheDocument();
    expect(screen.getByText("Current session concurrency ceiling")).toBeInTheDocument();
    expect(screen.getByText("Saved maximum concurrent trials after restart")).toBeInTheDocument();
    expect(screen.getAllByText(`${COUNT_OF_AVAILABLE_PARALLELISM} trial slots`)).toHaveLength(
      COUNT_OF_EXPECTED_CONCURRENCY_LABELS,
    );
    expect(
      screen.getByText(`${COUNT_OF_ESTIMATED_MEMORY_SUPPORTED_SLOTS} trial slots`),
    ).toBeInTheDocument();
    expect(screen.getByText("Memory limit source")).toBeInTheDocument();
    expect(screen.getByText("Process cgroup memory")).toBeInTheDocument();
    expect(screen.getByText("Configured maximum JVM heap")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /All available CPU parallelism/u })).toBeChecked();
    expect(screen.getByText(/You may choose a lower limit/u)).toBeInTheDocument();
  });

  it("shows the memory estimate separately from CPU concurrency", async () => {
    apiMocks.getSettings.mockResolvedValue({
      ...SETTINGS_OF_MACHINE,
      activeTrialSlotCapacity: COUNT_OF_AVAILABLE_PARALLELISM,
      memoryAdmission: {
        ...SETTINGS_OF_MACHINE.memoryAdmission,
        availableMemoryAtStartBytes: "0",
        maximumTrialSlotCapacityByMemory: 0,
        usableMemoryBudgetBytes: "0",
      },
      trialSlotCapacityAfterRestart: COUNT_OF_AVAILABLE_PARALLELISM,
    });

    renderSectionOfPerformance();

    await screen.findByText("Test CPU");
    expect(screen.getByText("Current session concurrency ceiling")).toBeInTheDocument();
    expect(screen.getByText("Saved maximum concurrent trials after restart")).toBeInTheDocument();
    expect(screen.getByText("Estimated memory-supported Trial slots")).toBeInTheDocument();
    expect(screen.getByText("0 trial slots")).toBeInTheDocument();
    expect(
      screen.getByText(/The current memory budget may not admit the configured Ludii JVM/u),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/VOLVELLE_JVM_MAX_HEAP_MIB or free system memory/u),
    ).toBeInTheDocument();
  });

  it("lets the user restore all CPU-available slots after choosing a lower ceiling", async () => {
    const settingsWithCustomLimit: MachineSettings = {
      ...SETTINGS_OF_MACHINE,
      activeTrialSlotCapacity: COUNT_OF_CUSTOM_TRIAL_SLOTS,
      preference: { limit: COUNT_OF_CUSTOM_TRIAL_SLOTS, mode: "limited" },
      trialSlotCapacityAfterRestart: COUNT_OF_CUSTOM_TRIAL_SLOTS,
    };
    apiMocks.getSettings.mockResolvedValue(settingsWithCustomLimit);
    apiMocks.updateTrialSlotPreference.mockResolvedValue({
      ...SETTINGS_OF_MACHINE,
      activeTrialSlotCapacity: COUNT_OF_CUSTOM_TRIAL_SLOTS,
      preference: { mode: "all_available" },
      trialSlotCapacityAfterRestart: COUNT_OF_AVAILABLE_PARALLELISM,
    });

    renderSectionOfPerformance();

    await screen.findByText("Test CPU");
    expect(screen.getByRole("radio", { name: /Custom limit/u })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /All available CPU parallelism/u }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(apiMocks.updateTrialSlotPreference).toHaveBeenCalledWith({
        mode: "all_available",
      });
    });
    expect(
      await screen.findByText(
        "Saved locally. Restart Volvelle for the selected concurrency ceiling to take effect.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(`${COUNT_OF_CUSTOM_TRIAL_SLOTS} trial slots`)).toBeInTheDocument();
    expect(screen.getByText(`${COUNT_OF_AVAILABLE_PARALLELISM} trial slots`)).toBeInTheDocument();
  });

  it("saves a lower custom trial-slot preference without implying a live pool resize", async () => {
    apiMocks.getSettings.mockResolvedValue(SETTINGS_OF_MACHINE);
    apiMocks.updateTrialSlotPreference.mockImplementation((preference: TrialSlotPreference) => ({
      ...SETTINGS_OF_MACHINE,
      preference,
      trialSlotCapacityAfterRestart:
        preference.mode === "limited" ? preference.limit : COUNT_OF_AVAILABLE_PARALLELISM,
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
    expect(COUNT_OF_CUSTOM_TRIAL_SLOTS).toBeLessThan(COUNT_OF_AVAILABLE_PARALLELISM);
    expect(
      await screen.findByText(
        "Saved locally. Restart Volvelle for the selected concurrency ceiling to take effect.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(`${COUNT_OF_AVAILABLE_PARALLELISM} trial slots`)).toBeInTheDocument();
    expect(screen.getByText(`${COUNT_OF_CUSTOM_TRIAL_SLOTS} trial slots`)).toBeInTheDocument();
  });
});
