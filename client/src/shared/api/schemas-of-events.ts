import { z } from "zod";

import type { EventOfMachineResourceUsage } from "@/shared/api/events";

import {
  SCHEMA_OF_MEMORY_BYTE_COUNT,
  isMemoryUsageConsistent,
} from "@/shared/api/schemas-of-memory";

const MAXIMUM_CPU_USAGE_PERCENT = 100;
const MINIMUM_CPU_USAGE_PERCENT = 0;

const SCHEMA_OF_MACHINE_RESOURCE_USAGE = z
  .object({
    availableMemoryBytes: SCHEMA_OF_MEMORY_BYTE_COUNT,
    cpuUsagePercent: z.number().min(MINIMUM_CPU_USAGE_PERCENT).max(MAXIMUM_CPU_USAGE_PERCENT),
    effectiveTrialSlotCapacity: z.number().int().nonnegative(),
    maximumTrialSlotCapacity: z.number().int().nonnegative(),
    totalMemoryBytes: SCHEMA_OF_MEMORY_BYTE_COUNT,
    usedMemoryBytes: SCHEMA_OF_MEMORY_BYTE_COUNT,
  })
  .refine(
    (usage) =>
      isMemoryUsageConsistent(
        usage.usedMemoryBytes,
        usage.availableMemoryBytes,
        usage.totalMemoryBytes,
      ),
    { error: "Used and available memory must add up to total memory." },
  )
  .refine((usage) => usage.effectiveTrialSlotCapacity <= usage.maximumTrialSlotCapacity, {
    error: "Effective trial-slot capacity cannot exceed its maximum.",
    path: ["effectiveTrialSlotCapacity"],
  }) satisfies z.ZodType<EventOfMachineResourceUsage>;

export { SCHEMA_OF_MACHINE_RESOURCE_USAGE };
