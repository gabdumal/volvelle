import { describe, expect, it } from "vite-plus/test";

import { percentageOfByteCount } from "@/shared/lib/numbers";

const BYTE_COUNT_OF_PART = "75";
const BYTE_COUNT_OF_TOTAL = "200";
const BYTE_COUNT_OF_ZERO = "0";
const BYTE_COUNT_ABOVE_TOTAL = "250";
const BYTE_COUNT_OF_MAXIMUM_U64 = "18446744073709551615";
const BYTE_COUNT_OF_TWICE_MAXIMUM_U64 = "36893488147419103230";
const EXPECTED_PERCENTAGE_OF_PART = 37.5;
const EXPECTED_PERCENTAGE_OF_HALF = 50;
const EXPECTED_PERCENTAGE_OF_ALL = 100;
const EXPECTED_PERCENTAGE_OF_ZERO = 0;

describe("percentageOfByteCount", () => {
  it("calculates a percentage from exact decimal byte counts", () => {
    expect(percentageOfByteCount(BYTE_COUNT_OF_PART, BYTE_COUNT_OF_TOTAL)).toBe(
      EXPECTED_PERCENTAGE_OF_PART,
    );
  });

  it("returns zero when the total byte count is zero", () => {
    expect(percentageOfByteCount(BYTE_COUNT_OF_PART, BYTE_COUNT_OF_ZERO)).toBe(
      EXPECTED_PERCENTAGE_OF_ZERO,
    );
  });

  it("clamps a count above the total to one hundred percent", () => {
    expect(percentageOfByteCount(BYTE_COUNT_ABOVE_TOTAL, BYTE_COUNT_OF_TOTAL)).toBe(
      EXPECTED_PERCENTAGE_OF_ALL,
    );
  });

  it("retains useful precision for large byte counts", () => {
    expect(percentageOfByteCount(BYTE_COUNT_OF_MAXIMUM_U64, BYTE_COUNT_OF_TWICE_MAXIMUM_U64)).toBe(
      EXPECTED_PERCENTAGE_OF_HALF,
    );
  });
});
