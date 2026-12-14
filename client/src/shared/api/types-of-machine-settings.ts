import type {
  PreferenceOfTrialSlots,
  ResponseOfMachineSettings_Serialize,
} from "@/shared/api/generated/machine/commands";

type SourceOfJvmMemoryLimit =
  | "cgroup_v1"
  | "cgroup_v2"
  | "host_available_memory"
  | "conservative_fallback";
type SourceOfJvmHeapConfiguration = "environment" | "default";

interface MemoryAdmissionForMachineSettings {
  availableMemoryAtStartBytes: string | null;
  effectiveMemoryLimitBytes: string | null;
  estimatedJvmMemoryBytes: string;
  maximumHeapBytes: string;
  maximumTrialSlotCapacityByMemory: number;
  nativeOverheadBytes: string;
  perTrialSlotMemoryBudgetBytes: string;
  sourceOfHeapConfiguration: SourceOfJvmHeapConfiguration;
  sourceOfMemoryLimit: SourceOfJvmMemoryLimit;
  systemApplicationReserveBytes: string | null;
  usableMemoryBudgetBytes: string;
}

type ResponseOfMachineSettings = ResponseOfMachineSettings_Serialize & {
  memoryAdmission: MemoryAdmissionForMachineSettings;
};

export type {
  MemoryAdmissionForMachineSettings,
  ResponseOfMachineSettings,
  SourceOfJvmHeapConfiguration,
  SourceOfJvmMemoryLimit,
  PreferenceOfTrialSlots,
};
