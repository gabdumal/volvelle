const MILLISECONDS_PER_SECOND = 1_000;
const SECONDS_PER_MINUTE = 60;

const DECIMAL_PLACES_FOR_DURATION = 2;

const formatDurationValueInSeconds = (durationInMilliseconds: number): string =>
  (durationInMilliseconds / MILLISECONDS_PER_SECOND).toFixed(DECIMAL_PLACES_FOR_DURATION);

export { MILLISECONDS_PER_SECOND, SECONDS_PER_MINUTE, formatDurationValueInSeconds };
