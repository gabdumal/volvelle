import type { EventOfMachineResourceUsage } from "@/shared/api/events";

import { SCHEMA_OF_MACHINE_RESOURCE_USAGE } from "@/shared/api/schemas-of-events";

type UsageOfMachineResources = EventOfMachineResourceUsage;

export { SCHEMA_OF_MACHINE_RESOURCE_USAGE };
export type { UsageOfMachineResources };
