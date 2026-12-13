import { EMPTY, PERCENTAGE_SCALE } from "./utils";

const DECIMAL_PLACES_FOR_PERCENTAGE = 0;
const PERCENTAGE_PRECISION = 100n;
const PERCENTAGE_SCALE_AS_BIGINT = BigInt(PERCENTAGE_SCALE);
const ZERO_AS_BIGINT = 0n;

const percentageOfTotal = (count: number, total: number): number => {
  if (total <= EMPTY) {
    return EMPTY;
  }

  return Math.min(PERCENTAGE_SCALE, Math.max(EMPTY, (count / total) * PERCENTAGE_SCALE));
};

/** Calculates a percentage from base-10 byte strings without lossy Number conversion. */
const percentageOfByteCount = (countInBytes: string, totalInBytes: string): number => {
  const count = BigInt(countInBytes);
  const total = BigInt(totalInBytes);

  if (total <= ZERO_AS_BIGINT) {
    return EMPTY;
  }

  const boundedCount = count > total ? total : count;
  const percentageInHundredths =
    (boundedCount * PERCENTAGE_SCALE_AS_BIGINT * PERCENTAGE_PRECISION) / total;

  return Number(percentageInHundredths) / Number(PERCENTAGE_PRECISION);
};

const formatPercentage = (percentageOfConcluded: number) =>
  percentageOfConcluded.toFixed(DECIMAL_PLACES_FOR_PERCENTAGE);

export { formatPercentage, percentageOfByteCount, percentageOfTotal };
