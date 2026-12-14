import type { EventOfMachineResourceUsage } from "@/shared/api/events";
import type { ResponseOfMachineSettings_Serialize } from "@/shared/api/generated/machine/commands";

const BYTES_PER_GIBIBYTE = 1_073_741_824n;
const CPU_USAGE_PERCENT = 42;
const COUNT_OF_AVAILABLE_PARALLELISM = 16;
const COUNT_OF_LOGICAL_PROCESSORS = 16;
const COUNT_OF_PHYSICAL_CORES = 8;
const COUNT_OF_TRIAL_SLOTS = 16;
const GIBIBYTES_OF_AVAILABLE_MEMORY = 14n;
const GIBIBYTES_OF_TOTAL_MEMORY = 32n;
const GIBIBYTES_OF_USED_MEMORY = 18n;
const MILLISECONDS_OF_TRIAL_SLOT_PREFERENCE_SAVE_ERROR_DELAY = 500;

const MACHINE_RESOURCE_USAGE: EventOfMachineResourceUsage = {
  availableMemoryBytes: String(GIBIBYTES_OF_AVAILABLE_MEMORY * BYTES_PER_GIBIBYTE),
  cpuUsagePercent: CPU_USAGE_PERCENT,
  effectiveTrialSlotCapacity: COUNT_OF_TRIAL_SLOTS,
  maximumTrialSlotCapacity: COUNT_OF_TRIAL_SLOTS,
  totalMemoryBytes: String(GIBIBYTES_OF_TOTAL_MEMORY * BYTES_PER_GIBIBYTE),
  usedMemoryBytes: String(GIBIBYTES_OF_USED_MEMORY * BYTES_PER_GIBIBYTE),
};

const MACHINE_SETTINGS: ResponseOfMachineSettings_Serialize = {
  activeTrialSlotCapacity: COUNT_OF_AVAILABLE_PARALLELISM,
  capabilities: {
    architecture: "x86_64",
    availableMemoryBytes: String(GIBIBYTES_OF_AVAILABLE_MEMORY * BYTES_PER_GIBIBYTE),
    availableParallelism: COUNT_OF_AVAILABLE_PARALLELISM,
    cpuModel: "Development CPU",
    logicalProcessorCount: COUNT_OF_LOGICAL_PROCESSORS,
    operatingSystem: "Linux",
    physicalCoreCount: COUNT_OF_PHYSICAL_CORES,
    totalMemoryBytes: String(GIBIBYTES_OF_TOTAL_MEMORY * BYTES_PER_GIBIBYTE),
  },
  preference: { mode: "all_available" },
  trialSlotCapacityAfterRestart: COUNT_OF_AVAILABLE_PARALLELISM,
};

export {
  MACHINE_RESOURCE_USAGE,
  MACHINE_SETTINGS,
  MILLISECONDS_OF_TRIAL_SLOT_PREFERENCE_SAVE_ERROR_DELAY,
};
