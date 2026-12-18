import { describe, expect, it } from "vite-plus/test";

import { SCHEMA_OF_MACHINE_SETTINGS } from "@/features/machine/data-access/schemas-of-machine-settings";

const COUNT_OF_AVAILABLE_PARALLELISM = 16;
const COUNT_OF_CUSTOM_TRIAL_SLOTS = 4;
const BYTES_OF_TOTAL_MEMORY = "32900000000";
const BYTES_OF_AVAILABLE_MEMORY = "14500000000";
const NUMERIC_MEMORY_BYTES_FOR_REJECTION = 32_000;
const MEMORY_BYTE_COUNT_ABOVE_UNSIGNED_64_BIT_MAXIMUM = "18446744073709551616";
const MACHINE_SETTINGS = {
  activeTrialSlotCapacity: COUNT_OF_AVAILABLE_PARALLELISM,
  capabilities: {
    architecture: "x86_64",
    availableMemoryBytes: BYTES_OF_AVAILABLE_MEMORY,
    availableParallelism: COUNT_OF_AVAILABLE_PARALLELISM,
    cpuModel: "Test CPU",
    logicalProcessorCount: COUNT_OF_AVAILABLE_PARALLELISM,
    operatingSystem: "Test OS",
    physicalCoreCount: 8,
    totalMemoryBytes: BYTES_OF_TOTAL_MEMORY,
  },
  preference: { mode: "all_available" },
  trialSlotCapacityAfterRestart: COUNT_OF_AVAILABLE_PARALLELISM,
};

describe("machine settings schemas", () => {
  it("accepts machine capabilities and automatic trial-slot allocation", () => {
    expect(SCHEMA_OF_MACHINE_SETTINGS.safeParse(MACHINE_SETTINGS).success).toBe(true);
  });

  it("preserves 64-bit memory measurements as decimal strings", () => {
    const capabilities = {
      ...MACHINE_SETTINGS.capabilities,
      availableMemoryBytes: "18446744073709551614",
      totalMemoryBytes: "18446744073709551615",
    };

    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        capabilities,
      }).success,
    ).toBe(true);
  });

  it("accepts unavailable hardware measurements while retaining process parallelism", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        capabilities: {
          ...MACHINE_SETTINGS.capabilities,
          availableMemoryBytes: null,
          logicalProcessorCount: null,
          totalMemoryBytes: null,
        },
      }).success,
    ).toBe(true);
  });

  it("rejects partially unavailable memory measurements", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        capabilities: {
          ...MACHINE_SETTINGS.capabilities,
          availableMemoryBytes: null,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects memory byte counts outside the unsigned 64-bit range", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        capabilities: {
          ...MACHINE_SETTINGS.capabilities,
          totalMemoryBytes: MEMORY_BYTE_COUNT_ABOVE_UNSIGNED_64_BIT_MAXIMUM,
        },
      }).success,
    ).toBe(false);
  });

  it("rejects available memory greater than total memory", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        capabilities: {
          ...MACHINE_SETTINGS.capabilities,
          availableMemoryBytes: "32900000001",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects non-decimal memory byte strings", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        capabilities: {
          ...MACHINE_SETTINGS.capabilities,
          totalMemoryBytes: "not-a-byte-count",
        },
      }).success,
    ).toBe(false);
  });

  it("rejects numeric memory byte values that could lose 64-bit precision", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        capabilities: {
          ...MACHINE_SETTINGS.capabilities,
          totalMemoryBytes: NUMERIC_MEMORY_BYTES_FOR_REJECTION,
        },
      }).success,
    ).toBe(false);
  });

  it("accepts a custom trial-slot limit", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        preference: {
          limit: COUNT_OF_CUSTOM_TRIAL_SLOTS,
          mode: "limited",
        },
      }).success,
    ).toBe(true);
  });

  it("rejects a zero custom trial-slot limit", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        preference: { limit: 0, mode: "limited" },
      }).success,
    ).toBe(false);
  });

  it("rejects non-positive trial-slot capacities", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        activeTrialSlotCapacity: 0,
      }).success,
    ).toBe(false);
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        trialSlotCapacityAfterRestart: 0,
      }).success,
    ).toBe(false);
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        trialSlotCapacityAfterRestart: -1,
      }).success,
    ).toBe(false);
  });
});
