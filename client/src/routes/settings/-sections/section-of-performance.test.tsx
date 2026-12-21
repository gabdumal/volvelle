import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type {
  PreferenceOfTrialSlots,
  ResponseOfMachineSettings_Serialize as ResponseOfMachineSettings,
} from "@/shared/api/generated/machine/commands";

import { SectionOfPerformance } from "./section-of-performance";

const apiMocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  updateMaximumJvmHeap: vi.fn(),
  updateTrialSlotPreference: vi.fn(),
}));

vi.mock("@/features/machine/data-access/api-of-machine", () => ({
  apiOfMachine: {
    getSettings: apiMocks.getSettings,
    updateMaximumJvmHeap: apiMocks.updateMaximumJvmHeap,
    updateTrialSlotPreference: apiMocks.updateTrialSlotPreference,
  },
}));

const DEFAULT_MAXIMUM_JVM_HEAP_MEBIBYTES = 1_536;
const COUNT_OF_AVAILABLE_PARALLELISM = 8;
const COUNT_OF_EXPECTED_CONCURRENCY_LABELS = 2;
const COUNT_OF_UNAVAILABLE_HARDWARE_MEASUREMENTS = 4;
const COUNT_OF_PHYSICAL_CORES = 8;
const COUNT_OF_CUSTOM_TRIAL_SLOTS = 4;
const COUNT_OF_TRIAL_SLOTS = COUNT_OF_AVAILABLE_PARALLELISM;
const AVAILABLE_MEMORY_BYTES = "14500000000";
const TOTAL_MEMORY_BYTES = "32900000000";
const SETTINGS_OF_MACHINE: ResponseOfMachineSettings = {
  activeMaximumHeapMebibytes: DEFAULT_MAXIMUM_JVM_HEAP_MEBIBYTES,
  activeTrialSlotCapacity: COUNT_OF_TRIAL_SLOTS,
  capabilities: {
    architecture: "x86_64",
    availableMemoryBytes: AVAILABLE_MEMORY_BYTES,
    availableParallelism: COUNT_OF_AVAILABLE_PARALLELISM,
    cpuModel: "Test CPU",
    logicalProcessorCount: COUNT_OF_AVAILABLE_PARALLELISM,
    maximumJvmHeapCapacityMebibytes: 23_532,
    operatingSystem: "Test OS",
    physicalCoreCount: COUNT_OF_PHYSICAL_CORES,
    totalMemoryBytes: TOTAL_MEMORY_BYTES,
  },
  maximumHeapMebibytesAfterRestart: DEFAULT_MAXIMUM_JVM_HEAP_MEBIBYTES,
  maximumHeapPreferenceMebibytes: DEFAULT_MAXIMUM_JVM_HEAP_MEBIBYTES,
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
    expect(screen.getByText("Available memory")).toBeInTheDocument();
    expect(screen.getByText("Test OS")).toBeInTheDocument();
    expect(screen.getByText("30.6 GiB")).toBeInTheDocument();
    expect(screen.getByText("13.5 GiB")).toBeInTheDocument();
    expect(screen.getByText("Current session concurrency ceiling")).toBeInTheDocument();
    expect(screen.getByLabelText("Maximum JVM heap (MiB)")).toHaveValue(
      DEFAULT_MAXIMUM_JVM_HEAP_MEBIBYTES,
    );
    expect(screen.getByText("Hardware-based maximum JVM heap")).toBeInTheDocument();
    expect(screen.getByText("Current session JVM heap ceiling")).toBeInTheDocument();
    expect(screen.getByText("Saved maximum heap after restart")).toBeInTheDocument();
    expect(screen.getByText("Saved maximum concurrent trials after restart")).toBeInTheDocument();
    expect(screen.getAllByText(`${COUNT_OF_AVAILABLE_PARALLELISM} trial slots`)).toHaveLength(
      COUNT_OF_EXPECTED_CONCURRENCY_LABELS,
    );
    expect(screen.getByRole("radio", { name: /All available CPU parallelism/u })).toBeChecked();
    expect(screen.getByText(/You may choose a lower limit/u)).toBeInTheDocument();
  });

  it("marks unavailable hardware readings without affecting process parallelism", async () => {
    apiMocks.getSettings.mockResolvedValue({
      ...SETTINGS_OF_MACHINE,
      capabilities: {
        ...SETTINGS_OF_MACHINE.capabilities,
        availableMemoryBytes: null,
        logicalProcessorCount: null,
        maximumJvmHeapCapacityMebibytes: null,
        totalMemoryBytes: null,
      },
    });

    renderSectionOfPerformance();

    expect(await screen.findByText("Available parallelism")).toBeInTheDocument();
    expect(screen.getAllByText("Unavailable")).toHaveLength(
      COUNT_OF_UNAVAILABLE_HARDWARE_MEASUREMENTS,
    );
  });

  it("lets the user restore all CPU-available slots after choosing a lower ceiling", async () => {
    const settingsWithCustomLimit: ResponseOfMachineSettings = {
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
      expect(apiMocks.updateTrialSlotPreference).toHaveBeenCalledOnce();
    });
    expect(apiMocks.updateTrialSlotPreference.mock.calls[0]?.[0]).toEqual({
      mode: "all_available",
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
    apiMocks.updateTrialSlotPreference.mockImplementation((preference: PreferenceOfTrialSlots) => ({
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
