import { z } from "zod";

import type { EventOfMachineResourceUsage } from "@/shared/api/events";

const MAXIMUM_CPU_USAGE_PERCENT = 100;
const MINIMUM_CPU_USAGE_PERCENT = 0;

const SCHEMA_OF_MACHINE_RESOURCE_USAGE = z
  .object({
    availableMemoryBytes: z.number().int().nonnegative(),
    cpuUsagePercent: z.number().min(MINIMUM_CPU_USAGE_PERCENT).max(MAXIMUM_CPU_USAGE_PERCENT),
    totalMemoryBytes: z.number().int().nonnegative(),
    usedMemoryBytes: z.number().int().nonnegative(),
  })
  .refine(
    (usage) => usage.usedMemoryBytes + usage.availableMemoryBytes === usage.totalMemoryBytes,
    { message: "Used and available memory must add up to total memory." },
  ) satisfies z.ZodType<EventOfMachineResourceUsage>;

export { SCHEMA_OF_MACHINE_RESOURCE_USAGE };
