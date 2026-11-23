import { Segmenter } from "@formatjs/intl-segmenter";

const graphemeCount = (value: string, locale = "en"): number => {
  const segmenter = new Segmenter(locale, { granularity: "grapheme" });
  return Array.from(segmenter.segment(value)).length;
};

export { graphemeCount };
