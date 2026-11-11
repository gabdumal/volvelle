import { Segmenter } from "@formatjs/intl-segmenter";

const capitalizeFirst = (text: string, locale = "en"): string => {
  const segmenter = new Segmenter(locale, {
    granularity: "grapheme",
  });

  const segments = Array.from(
    segmenter.segment(text),
    ({ segment }) => segment,
  );

  const firstSegment = segments.shift();

  if (typeof firstSegment !== "string") {
    return text;
  }

  return firstSegment.toLocaleUpperCase(locale).concat(segments.join(""));
};

export { capitalizeFirst };
