import { z } from "zod";

import { graphemeCount } from "@/lib/graphemes";

interface GraphemeLengthMessages {
  max: string;
  min?: string;
}

/** Validates a string against minimum and maximum grapheme counts. */
const graphemeLengthSchema = <
  Rule extends { maxGraphemes: number; minGraphemes: number },
>(
  rule: Rule,
  messages: GraphemeLengthMessages,
) =>
  z.string().superRefine((value, context) => {
    const length = graphemeCount(value);

    if (length < rule.minGraphemes) {
      context.addIssue({
        code: "custom",
        message:
          messages.min ??
          `Must contain at least ${rule.minGraphemes} characters.`,
      });
    }

    if (length > rule.maxGraphemes) {
      context.addIssue({
        code: "custom",
        message: messages.max,
      });
    }
  });

export { graphemeLengthSchema };
