import { describe, expect, it } from "vite-plus/test";

import {
  SCHEMA_OF_MACHINE_SETTINGS,
  SCHEMA_OF_TRIAL_SLOT_PREFERENCE,
} from "@/features/machine/data-access/schemas-of-machine-settings";

const COUNT_OF_AVAILABLE_PARALLELISM = 16;
const COUNT_OF_CUSTOM_TRIAL_SLOTS = 4;
const BYTES_PER_MEBIBYTE = 1_048_576n;
const DIVISOR_FOR_PROPORTIONAL_MEMORY_RESERVE = 20n;
const MINIMUM_SYSTEM_APPLICATION_RESERVE_BYTES = 1_536n * BYTES_PER_MEBIBYTE;
const BYTES_OF_TOTAL_MEMORY = 32_900_000_000n;
const BYTES_OF_AVAILABLE_MEMORY = 14_500_000_000n;
const SYSTEM_APPLICATION_RESERVE_BYTES =
  BYTES_OF_TOTAL_MEMORY / DIVISOR_FOR_PROPORTIONAL_MEMORY_RESERVE >
  MINIMUM_SYSTEM_APPLICATION_RESERVE_BYTES
    ? BYTES_OF_TOTAL_MEMORY / DIVISOR_FOR_PROPORTIONAL_MEMORY_RESERVE
    : MINIMUM_SYSTEM_APPLICATION_RESERVE_BYTES;
const USABLE_MEMORY_BUDGET_BYTES = BYTES_OF_AVAILABLE_MEMORY - SYSTEM_APPLICATION_RESERVE_BYTES;
const MAXIMUM_HEAP_BYTES = 1_536n * BYTES_PER_MEBIBYTE;
const NATIVE_OVERHEAD_BYTES = 768n * BYTES_PER_MEBIBYTE;
const ESTIMATED_JVM_MEMORY_BYTES = MAXIMUM_HEAP_BYTES + NATIVE_OVERHEAD_BYTES;
const PER_TRIAL_SLOT_MEMORY_BUDGET_BYTES = ESTIMATED_JVM_MEMORY_BYTES;
const INITIAL_RUNTIME_SLOT_CAPACITY = 1;
const MAXIMUM_TRIAL_SLOT_CAPACITY_BY_MEMORY =
  Number(
    (USABLE_MEMORY_BUDGET_BYTES - ESTIMATED_JVM_MEMORY_BYTES) / PER_TRIAL_SLOT_MEMORY_BUDGET_BYTES,
  ) + INITIAL_RUNTIME_SLOT_CAPACITY;
const NUMERIC_MEMORY_BYTES_FOR_REJECTION = 32_000;
const MEMORY_BYTE_COUNT_ABOVE_UNSIGNED_64_BIT_MAXIMUM = "18446744073709551616";
const MACHINE_SETTINGS = {
  activeTrialSlotCapacity: COUNT_OF_AVAILABLE_PARALLELISM,
  capabilities: {
    architecture: "x86_64",
    availableMemoryBytes: String(BYTES_OF_AVAILABLE_MEMORY),
    availableParallelism: COUNT_OF_AVAILABLE_PARALLELISM,
    cpuModel: "Test CPU",
    logicalProcessorCount: COUNT_OF_AVAILABLE_PARALLELISM,
    operatingSystem: "Test OS",
    physicalCoreCount: 8,
    totalMemoryBytes: String(BYTES_OF_TOTAL_MEMORY),
  },
  memoryAdmission: {
    availableMemoryAtStartBytes: String(BYTES_OF_AVAILABLE_MEMORY),
    effectiveMemoryLimitBytes: String(BYTES_OF_TOTAL_MEMORY),
    estimatedJvmMemoryBytes: String(ESTIMATED_JVM_MEMORY_BYTES),
    maximumHeapBytes: String(MAXIMUM_HEAP_BYTES),
    maximumTrialSlotCapacityByMemory: MAXIMUM_TRIAL_SLOT_CAPACITY_BY_MEMORY,
    nativeOverheadBytes: String(NATIVE_OVERHEAD_BYTES),
    perTrialSlotMemoryBudgetBytes: String(PER_TRIAL_SLOT_MEMORY_BUDGET_BYTES),
    sourceOfHeapConfiguration: "default",
    sourceOfMemoryLimit: "cgroup_v2",
    systemApplicationReserveBytes: String(SYSTEM_APPLICATION_RESERVE_BYTES),
    usableMemoryBudgetBytes: String(USABLE_MEMORY_BUDGET_BYTES),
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

  it("preserves exact 64-bit byte counts in the JVM memory-admission estimate", () => {
    const maximumUnsigned64BitValue = "18446744073709551615";
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        memoryAdmission: {
          ...MACHINE_SETTINGS.memoryAdmission,
          estimatedJvmMemoryBytes: maximumUnsigned64BitValue,
          maximumHeapBytes: maximumUnsigned64BitValue,
        },
      }).success,
    ).toBe(true);
  });

  it("rejects non-string JVM memory-admission byte counts", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        memoryAdmission: {
          ...MACHINE_SETTINGS.memoryAdmission,
          maximumHeapBytes: NUMERIC_MEMORY_BYTES_FOR_REJECTION,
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
      SCHEMA_OF_TRIAL_SLOT_PREFERENCE.safeParse({
        limit: COUNT_OF_CUSTOM_TRIAL_SLOTS,
        mode: "limited",
      }).success,
    ).toBe(true);
  });

  it("rejects a zero custom trial-slot limit", () => {
    expect(SCHEMA_OF_TRIAL_SLOT_PREFERENCE.safeParse({ limit: 0, mode: "limited" }).success).toBe(
      false,
    );
  });

  it("keeps CPU concurrency separate from a zero memory-admission estimate", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        activeTrialSlotCapacity: COUNT_OF_AVAILABLE_PARALLELISM,
        memoryAdmission: {
          ...MACHINE_SETTINGS.memoryAdmission,
          availableMemoryAtStartBytes: "0",
          maximumTrialSlotCapacityByMemory: 0,
          usableMemoryBudgetBytes: "0",
        },
        trialSlotCapacityAfterRestart: COUNT_OF_AVAILABLE_PARALLELISM,
      }).success,
    ).toBe(true);
  });

  it("rejects a negative trial-slot capacity", () => {
    expect(
      SCHEMA_OF_MACHINE_SETTINGS.safeParse({
        ...MACHINE_SETTINGS,
        trialSlotCapacityAfterRestart: -1,
      }).success,
    ).toBe(false);
  });
});
