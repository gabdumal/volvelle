import { segmentGraphemes } from "@/lib/graphemes";

const capitalizeFirst = (text: string, locale = "en"): string => {
  const segments = segmentGraphemes(text, locale);
  const firstSegment = segments.shift();

  if (typeof firstSegment !== "string") {
    return text;
  }

  return firstSegment.toLocaleUpperCase(locale).concat(segments.join(""));
};

export { capitalizeFirst };
