import { z } from "zod";

import type { EventOfMachineResourceUsage } from "@/shared/api/events";

import {
  SCHEMA_OF_MEMORY_BYTE_COUNT,
  isMemoryUsageConsistent,
} from "@/shared/api/schemas-of-memory";

const MAXIMUM_CPU_USAGE_PERCENT = 100;
const MINIMUM_CPU_USAGE_PERCENT = 0;

const areMachineMemoryMeasurementsConsistent = (usage: EventOfMachineResourceUsage): boolean => {
  if (
    usage.usedMemoryBytes === null ||
    usage.availableMemoryBytes === null ||
    usage.totalMemoryBytes === null
  ) {
    return (
      usage.usedMemoryBytes === null &&
      usage.availableMemoryBytes === null &&
      usage.totalMemoryBytes === null
    );
  }

  return isMemoryUsageConsistent(
    usage.usedMemoryBytes,
    usage.availableMemoryBytes,
    usage.totalMemoryBytes,
  );
};

const SCHEMA_OF_MACHINE_RESOURCE_USAGE = z
  .object({
    availableMemoryBytes: SCHEMA_OF_MEMORY_BYTE_COUNT.nullable(),
    cpuUsagePercent: z
      .number()
      .min(MINIMUM_CPU_USAGE_PERCENT)
      .max(MAXIMUM_CPU_USAGE_PERCENT)
      .nullable(),
    totalMemoryBytes: SCHEMA_OF_MEMORY_BYTE_COUNT.nullable(),
    usedMemoryBytes: SCHEMA_OF_MEMORY_BYTE_COUNT.nullable(),
  })
  .refine(areMachineMemoryMeasurementsConsistent, {
    error: "Used and available memory must add up to total memory.",
  }) satisfies z.ZodType<EventOfMachineResourceUsage>;

export { SCHEMA_OF_MACHINE_RESOURCE_USAGE };
