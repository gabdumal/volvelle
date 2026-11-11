import { Segmenter } from "@formatjs/intl-segmenter";

const segmentGraphemes = (value: string, locale = "en"): string[] => {
  const segmenter = new Segmenter(locale, {
    granularity: "grapheme",
  });

  return Array.from(segmenter.segment(value), ({ segment }) => segment);
};

const graphemeCount = (value: string, locale = "en"): number =>
  segmentGraphemes(value, locale).length;

export { graphemeCount, segmentGraphemes };
