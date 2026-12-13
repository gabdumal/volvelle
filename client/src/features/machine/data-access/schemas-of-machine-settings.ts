import { z } from "zod";

import type {
  PreferenceOfSimulationWorkers,
  ResponseOfMachineSettings_Serialize,
} from "@/shared/api/generated/machine/commands";

import {
  SCHEMA_OF_MEMORY_BYTE_COUNT,
  isMemoryByteCountAtMost,
} from "@/shared/api/schemas-of-memory";

const MINIMUM_COUNT_OF_SIMULATION_WORKERS = 1;
const MINIMUM_LENGTH_OF_NON_EMPTY_STRING = 1;

const SCHEMA_OF_SIMULATION_WORKER_PREFERENCE = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("all_available") }),
  z.object({
    limit: z.number().int().min(MINIMUM_COUNT_OF_SIMULATION_WORKERS),
    mode: z.literal("limited"),
  }),
]) satisfies z.ZodType<PreferenceOfSimulationWorkers>;

const SCHEMA_OF_MACHINE_CAPABILITIES = z
  .object({
    architecture: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
    availableMemoryBytes: SCHEMA_OF_MEMORY_BYTE_COUNT,
    availableParallelism: z.number().int().positive(),
    cpuModel: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
    logicalProcessorCount: z.number().int().positive(),
    operatingSystem: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
    physicalCoreCount: z.number().int().positive().nullable(),
    totalMemoryBytes: SCHEMA_OF_MEMORY_BYTE_COUNT,
  })
  .refine(
    (capabilities) =>
      isMemoryByteCountAtMost(capabilities.availableMemoryBytes, capabilities.totalMemoryBytes),
    { error: "Available memory cannot exceed total memory." },
  );

const SCHEMA_OF_MACHINE_SETTINGS = z.object({
  activeWorkerCapacity: z.number().int().nonnegative(),
  capabilities: SCHEMA_OF_MACHINE_CAPABILITIES,
  preference: SCHEMA_OF_SIMULATION_WORKER_PREFERENCE,
  workerCapacityAfterRestart: z.number().int().nonnegative(),
}) satisfies z.ZodType<ResponseOfMachineSettings_Serialize>;

type SimulationWorkerPreference = PreferenceOfSimulationWorkers;
type MachineSettings = ResponseOfMachineSettings_Serialize;

export {
  SCHEMA_OF_MACHINE_CAPABILITIES,
  SCHEMA_OF_MACHINE_SETTINGS,
  SCHEMA_OF_SIMULATION_WORKER_PREFERENCE,
};
export type { MachineSettings, SimulationWorkerPreference };
