import { describe, expect, it } from "vite-plus/test";

import { SCHEMA_OF_MACHINE_RESOURCE_USAGE } from "@/features/machine/data-access/schemas-of-machine-resources";

const MEMORY_BYTE_COUNT_ABOVE_UNSIGNED_64_BIT_MAXIMUM = "18446744073709551616";
const USAGE_OF_MACHINE_RESOURCES = {
  availableMemoryBytes: "13600",
  cpuUsagePercent: 42.5,
  totalMemoryBytes: "32000",
  usedMemoryBytes: "18400",
};

describe("machine resource usage schema", () => {
  it("accepts finite system utilization and consistent memory measurements", () => {
    expect(SCHEMA_OF_MACHINE_RESOURCE_USAGE.safeParse(USAGE_OF_MACHINE_RESOURCES).success).toBe(
      true,
    );
  });

  it("accepts unavailable measurements without substituting zero", () => {
    expect(
      SCHEMA_OF_MACHINE_RESOURCE_USAGE.safeParse({
        availableMemoryBytes: null,
        cpuUsagePercent: null,
        totalMemoryBytes: null,
        usedMemoryBytes: null,
      }).success,
    ).toBe(true);
  });

  it("rejects partially unavailable memory measurements", () => {
    expect(
      SCHEMA_OF_MACHINE_RESOURCE_USAGE.safeParse({
        ...USAGE_OF_MACHINE_RESOURCES,
        totalMemoryBytes: null,
      }).success,
    ).toBe(false);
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
        availableMemoryBytes: "12000",
      }).success,
    ).toBe(false);
  });

  it("rejects memory byte counts outside the unsigned 64-bit range", () => {
    expect(
      SCHEMA_OF_MACHINE_RESOURCE_USAGE.safeParse({
        ...USAGE_OF_MACHINE_RESOURCES,
        availableMemoryBytes: "0",
        totalMemoryBytes: MEMORY_BYTE_COUNT_ABOVE_UNSIGNED_64_BIT_MAXIMUM,
        usedMemoryBytes: MEMORY_BYTE_COUNT_ABOVE_UNSIGNED_64_BIT_MAXIMUM,
      }).success,
    ).toBe(false);
  });

  it("rejects non-decimal memory byte strings", () => {
    expect(
      SCHEMA_OF_MACHINE_RESOURCE_USAGE.safeParse({
        ...USAGE_OF_MACHINE_RESOURCES,
        totalMemoryBytes: "not-a-byte-count",
      }).success,
    ).toBe(false);
  });

  it("rejects numeric memory byte counts so event payloads remain lossless", () => {
    expect(
      SCHEMA_OF_MACHINE_RESOURCE_USAGE.safeParse({
        ...USAGE_OF_MACHINE_RESOURCES,
        totalMemoryBytes: 32_000,
      }).success,
    ).toBe(false);
  });
});
