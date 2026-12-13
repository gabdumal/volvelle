import { z } from "zod";

const MAXIMUM_MEMORY_BYTE_COUNT = 18_446_744_073_709_551_615n;
const REGEX_OF_UNSIGNED_DECIMAL_INTEGER = /^\d+$/u;

const isMemoryByteCountWithinUnsigned64BitRange = (byteCount: string): boolean => {
  if (!REGEX_OF_UNSIGNED_DECIMAL_INTEGER.test(byteCount)) {
    return false;
  }

  return BigInt(byteCount) <= MAXIMUM_MEMORY_BYTE_COUNT;
};

const isMemoryByteCountAtMost = (byteCount: string, maximumByteCount: string): boolean => {
  if (
    !REGEX_OF_UNSIGNED_DECIMAL_INTEGER.test(byteCount) ||
    !REGEX_OF_UNSIGNED_DECIMAL_INTEGER.test(maximumByteCount)
  ) {
    return false;
  }

  return BigInt(byteCount) <= BigInt(maximumByteCount);
};

const isMemoryUsageConsistent = (
  usedMemoryBytes: string,
  availableMemoryBytes: string,
  totalMemoryBytes: string,
): boolean => {
  const memoryByteCounts = [usedMemoryBytes, availableMemoryBytes, totalMemoryBytes];

  if (!memoryByteCounts.every((byteCount) => REGEX_OF_UNSIGNED_DECIMAL_INTEGER.test(byteCount))) {
    return false;
  }

  return BigInt(usedMemoryBytes) + BigInt(availableMemoryBytes) === BigInt(totalMemoryBytes);
};

const SCHEMA_OF_MEMORY_BYTE_COUNT = z.string().refine(isMemoryByteCountWithinUnsigned64BitRange, {
  message: "Memory byte count must be a decimal unsigned 64-bit integer.",
});

export { isMemoryByteCountAtMost, isMemoryUsageConsistent, SCHEMA_OF_MEMORY_BYTE_COUNT };
