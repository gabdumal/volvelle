import { z } from "zod";

import type { ResponseOfBackupCreation } from "@/shared/api/generated/machine/commands";
import type {
  PreferenceOfTrialSlots,
  ResponseOfMachineSettings,
} from "@/shared/api/types-of-machine-settings";

import {
  SCHEMA_OF_MEMORY_BYTE_COUNT,
  isMemoryByteCountAtMost,
} from "@/shared/api/schemas-of-memory";

const MINIMUM_COUNT_OF_TRIAL_SLOTS = 1;
const MINIMUM_LENGTH_OF_NON_EMPTY_STRING = 1;

const SCHEMA_OF_TRIAL_SLOT_PREFERENCE = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("all_available") }),
  z.object({
    limit: z.number().int().min(MINIMUM_COUNT_OF_TRIAL_SLOTS),
    mode: z.literal("limited"),
  }),
]) satisfies z.ZodType<PreferenceOfTrialSlots>;

const SCHEMA_OF_MACHINE_CAPABILITIES = z
  .object({
    architecture: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
    availableMemoryBytes: SCHEMA_OF_MEMORY_BYTE_COUNT.nullable(),
    availableParallelism: z.number().int().positive(),
    cpuModel: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
    logicalProcessorCount: z.number().int().positive().nullable(),
    operatingSystem: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
    physicalCoreCount: z.number().int().positive().nullable(),
    totalMemoryBytes: SCHEMA_OF_MEMORY_BYTE_COUNT.nullable(),
  })
  .refine(
    (capabilities) => {
      const { availableMemoryBytes, totalMemoryBytes } = capabilities;
      if (availableMemoryBytes === null || totalMemoryBytes === null) {
        return availableMemoryBytes === null && totalMemoryBytes === null;
      }
      return isMemoryByteCountAtMost(availableMemoryBytes, totalMemoryBytes);
    },
    { error: "Available memory cannot exceed total memory." },
  );

const SCHEMA_OF_BACKUP_CREATION = z.object({
  directoryName: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
}) satisfies z.ZodType<ResponseOfBackupCreation>;

const SCHEMA_OF_MACHINE_SETTINGS = z.object({
  activeTrialSlotCapacity: z.number().int().nonnegative(),
  capabilities: SCHEMA_OF_MACHINE_CAPABILITIES,
  preference: SCHEMA_OF_TRIAL_SLOT_PREFERENCE,
  trialSlotCapacityAfterRestart: z.number().int().nonnegative(),
}) satisfies z.ZodType<ResponseOfMachineSettings>;

type TrialSlotPreference = PreferenceOfTrialSlots;
type MachineSettings = z.infer<typeof SCHEMA_OF_MACHINE_SETTINGS>;

export {
  SCHEMA_OF_BACKUP_CREATION,
  SCHEMA_OF_MACHINE_CAPABILITIES,
  SCHEMA_OF_MACHINE_SETTINGS,
  SCHEMA_OF_TRIAL_SLOT_PREFERENCE,
};
export type { MachineSettings, TrialSlotPreference };
