import { describe, expect, it } from "vite-plus/test";

import {
  SCHEMA_OF_MACHINE_SETTINGS,
  SCHEMA_OF_SIMULATION_WORKER_PREFERENCE,
} from "@/features/machine/data-access/schemas-of-machine-settings";

const COUNT_OF_AVAILABLE_PARALLELISM = 16;
const COUNT_OF_ACTIVE_WORKERS = 16;
const COUNT_OF_CUSTOM_WORKERS = 4;
const BYTES_OF_TOTAL_MEMORY = "32000";
const BYTES_OF_AVAILABLE_MEMORY = "12000";
const NUMERIC_MEMORY_BYTES_FOR_REJECTION = 32_000;
const MEMORY_BYTE_COUNT_ABOVE_UNSIGNED_64_BIT_MAXIMUM = "18446744073709551616";
const MACHINE_SETTINGS = {
  activeWorkerCapacity: COUNT_OF_ACTIVE_WORKERS,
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
  workerCapacityAfterRestart: COUNT_OF_AVAILABLE_PARALLELISM,
};

describe("machine settings schemas", () => {
  it("accepts machine capabilities and automatic worker allocation", () => {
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
          availableMemoryBytes: "32001",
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

  it("accepts a custom worker limit", () => {
    expect(
      SCHEMA_OF_SIMULATION_WORKER_PREFERENCE.safeParse({
        limit: COUNT_OF_CUSTOM_WORKERS,
        mode: "limited",
      }).success,
    ).toBe(true);
  });

  it("rejects a zero custom worker limit", () => {
    expect(
      SCHEMA_OF_SIMULATION_WORKER_PREFERENCE.safeParse({ limit: 0, mode: "limited" }).success,
    ).toBe(false);
  });

  it("accepts zero worker capacity when memory admission rejects JVM processes", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        activeWorkerCapacity: 0,
        workerCapacityAfterRestart: 0,
      }).success,
    ).toBe(true);
  });

  it("rejects a negative worker capacity", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        workerCapacityAfterRestart: -1,
      }).success,
    ).toBe(false);
  });
});
