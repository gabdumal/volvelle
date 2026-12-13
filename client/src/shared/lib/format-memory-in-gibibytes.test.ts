import { describe, expect, it } from "vite-plus/test";

import { formatMemoryInGibibytes } from "@/shared/lib/format-memory-in-gibibytes";

const BYTES_PER_GIBIBYTE = 1_073_741_824n;
const DIVISOR_FOR_HALF_OF_ONE_TENTH = 20n;
const ONE_BYTE = 1n;
const GIBIBYTES_OF_TOTAL_MEMORY = 32n;
const BYTES_FOR_DECIMAL_GIGABYTE_EXAMPLE = "32900000000";

describe("formatMemoryInGibibytes", () => {
  it("formats exact binary GiB quantities to one decimal place", () => {
    expect(formatMemoryInGibibytes(String(GIBIBYTES_OF_TOTAL_MEMORY * BYTES_PER_GIBIBYTE))).toBe(
      "32.0",
    );
  });

  it("converts base-10 gigabyte byte quantities to binary GiB", () => {
    expect(formatMemoryInGibibytes(BYTES_FOR_DECIMAL_GIGABYTE_EXAMPLE)).toBe("30.6");
  });

  it("preserves precision when formatting the maximum unsigned 64-bit byte count", () => {
    expect(formatMemoryInGibibytes("18446744073709551615")).toBe("17179869184.0");
  });

  it("rounds to one decimal place using exact byte arithmetic", () => {
    const minimumWholeByteCountAtHalfOfOneTenth =
      (BYTES_PER_GIBIBYTE + DIVISOR_FOR_HALF_OF_ONE_TENTH - ONE_BYTE) /
      DIVISOR_FOR_HALF_OF_ONE_TENTH;

    expect(
      formatMemoryInGibibytes(
        String(BYTES_PER_GIBIBYTE + minimumWholeByteCountAtHalfOfOneTenth - ONE_BYTE),
      ),
    ).toBe("1.0");
    expect(
      formatMemoryInGibibytes(String(BYTES_PER_GIBIBYTE + minimumWholeByteCountAtHalfOfOneTenth)),
    ).toBe("1.1");
  });
});
