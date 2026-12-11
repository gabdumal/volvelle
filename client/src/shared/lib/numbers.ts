import { EMPTY, PERCENTAGE_SCALE } from "./utils";

const DECIMAL_PLACES_FOR_PERCENTAGE = 0;

const percentageOfTotal = (count: number, total: number): number => {
  if (total <= EMPTY) {
    return EMPTY;
  }

  return Math.min(PERCENTAGE_SCALE, Math.max(EMPTY, (count / total) * PERCENTAGE_SCALE));
};

const formatPercentage = (percentageOfConcluded: number) =>
  percentageOfConcluded.toFixed(DECIMAL_PLACES_FOR_PERCENTAGE);

export { percentageOfTotal, formatPercentage };
