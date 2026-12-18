import type {
  PreferenceOfTrialSlots,
  ResponseOfMachineSettings_Serialize,
} from "@/shared/api/generated/machine/commands";

type CapabilitiesOfMachineForSettings = Omit<
  ResponseOfMachineSettings_Serialize["capabilities"],
  "logicalProcessorCount" | "totalMemoryBytes" | "availableMemoryBytes"
> & {
  logicalProcessorCount: number | null;
  totalMemoryBytes: string | null;
  availableMemoryBytes: string | null;
};

type ResponseOfMachineSettings = Omit<ResponseOfMachineSettings_Serialize, "capabilities"> & {
  capabilities: CapabilitiesOfMachineForSettings;
};

export type { PreferenceOfTrialSlots, ResponseOfMachineSettings };
