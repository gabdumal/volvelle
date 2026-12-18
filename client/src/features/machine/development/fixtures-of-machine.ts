import type { EventOfMachineResourceUsage } from "@/shared/api/events";
import type { ResponseOfMachineSettings } from "@/shared/api/types-of-machine-settings";

const BYTES_PER_GIBIBYTE = 1_073_741_824n;
const CPU_USAGE_PERCENT = 42;
const COUNT_OF_AVAILABLE_PARALLELISM = 16;
const COUNT_OF_LOGICAL_PROCESSORS = 16;
const COUNT_OF_PHYSICAL_CORES = 8;
const GIBIBYTES_OF_AVAILABLE_MEMORY = 14n;
const GIBIBYTES_OF_TOTAL_MEMORY = 32n;
const GIBIBYTES_OF_USED_MEMORY = 18n;
const TOTAL_MEMORY_BYTES = GIBIBYTES_OF_TOTAL_MEMORY * BYTES_PER_GIBIBYTE;
const AVAILABLE_MEMORY_BYTES = GIBIBYTES_OF_AVAILABLE_MEMORY * BYTES_PER_GIBIBYTE;

const MACHINE_RESOURCE_USAGE: EventOfMachineResourceUsage = {
  availableMemoryBytes: String(AVAILABLE_MEMORY_BYTES),
  cpuUsagePercent: CPU_USAGE_PERCENT,
  totalMemoryBytes: String(TOTAL_MEMORY_BYTES),
  usedMemoryBytes: String(GIBIBYTES_OF_USED_MEMORY * BYTES_PER_GIBIBYTE),
};

const MACHINE_SETTINGS: ResponseOfMachineSettings = {
  activeTrialSlotCapacity: COUNT_OF_AVAILABLE_PARALLELISM,
  capabilities: {
    architecture: "x86_64",
    availableMemoryBytes: String(AVAILABLE_MEMORY_BYTES),
    availableParallelism: COUNT_OF_AVAILABLE_PARALLELISM,
    cpuModel: "Development CPU",
    logicalProcessorCount: COUNT_OF_LOGICAL_PROCESSORS,
    operatingSystem: "Linux",
    physicalCoreCount: COUNT_OF_PHYSICAL_CORES,
    totalMemoryBytes: String(TOTAL_MEMORY_BYTES),
  },
  preference: { mode: "all_available" },
  trialSlotCapacityAfterRestart: COUNT_OF_AVAILABLE_PARALLELISM,
};

export { MACHINE_RESOURCE_USAGE, MACHINE_SETTINGS };
