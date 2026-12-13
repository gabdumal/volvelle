const BYTES_PER_GIBIBYTE = 1_073_741_824n;
const TENTHS_PER_GIBIBYTE = 10n;
const HALF_OF_GIBIBYTE_IN_BYTES = BYTES_PER_GIBIBYTE / 2n;

/** Formats an exact decimal byte count as GiB rounded to one decimal place. */
const formatMemoryInGibibytes = (bytes: string): string => {
  const roundedTenthsOfGibibyte =
    (BigInt(bytes) * TENTHS_PER_GIBIBYTE + HALF_OF_GIBIBYTE_IN_BYTES) / BYTES_PER_GIBIBYTE;

  const wholeGibibytes = roundedTenthsOfGibibyte / TENTHS_PER_GIBIBYTE;
  const fractionalGibibytes = roundedTenthsOfGibibyte % TENTHS_PER_GIBIBYTE;

  return `${wholeGibibytes}.${fractionalGibibytes}`;
};

export { formatMemoryInGibibytes };
