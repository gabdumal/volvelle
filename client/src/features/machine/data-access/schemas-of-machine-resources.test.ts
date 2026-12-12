import { describe, expect, it } from "vite-plus/test";

import { SCHEMA_OF_MACHINE_RESOURCE_USAGE } from "@/features/machine/data-access/schemas-of-machine-resources";

const USAGE_OF_MACHINE_RESOURCES = {
  availableMemoryBytes: 13_600,
  cpuUsagePercent: 42.5,
  totalMemoryBytes: 32_000,
  usedMemoryBytes: 18_400,
};

describe("machine resource usage schema", () => {
  it("accepts finite system utilization and consistent memory measurements", () => {
    expect(SCHEMA_OF_MACHINE_RESOURCE_USAGE.safeParse(USAGE_OF_MACHINE_RESOURCES).success).toBe(
      true,
    );
  });

  it("rejects CPU percentages outside the valid range", () => {
    expect(
      SCHEMA_OF_MACHINE_RESOURCE_USAGE.safeParse({
        ...USAGE_OF_MACHINE_RESOURCES,
        cpuUsagePercent: 101,
      }).success,
    ).toBe(false);
  });

  it("rejects inconsistent memory measurements", () => {
    expect(
      SCHEMA_OF_MACHINE_RESOURCE_USAGE.safeParse({
        ...USAGE_OF_MACHINE_RESOURCES,
        availableMemoryBytes: 12_000,
      }).success,
    ).toBe(false);
  });
});
