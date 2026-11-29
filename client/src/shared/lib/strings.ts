import { Segmenter } from "@formatjs/intl-segmenter";

const GRAPHEME_SEGMENTER = new Segmenter("en", { granularity: "grapheme" });

const countGraphemes = (text: string): number =>
  Array.from(GRAPHEME_SEGMENTER.segment(text)).length;

const capitalizeFirst = (text: string, locale = "en"): string => {
  const segments = Array.from(
    new Segmenter(locale, { granularity: "grapheme" }).segment(text),
    (segment) => segment.segment,
  );
  const firstSegment = segments.shift();

  if (typeof firstSegment !== "string") {
    return text;
  }

  return firstSegment.toLocaleUpperCase(locale).concat(segments.join(""));
};

export { capitalizeFirst, countGraphemes };
