import { z } from "zod";

import { graphemeCount } from "@/shared/lib/graphemes";

const schemaOfGraphemeLength = (minGraphemes: number, maxGraphemes: number, label: string) =>
  z.string().superRefine((value, context) => {
    const length = graphemeCount(value);
    if (length < minGraphemes) {
      context.addIssue({ code: "custom", message: `${label} is required.` });
    }
    if (length > maxGraphemes) {
      context.addIssue({
        code: "custom",
        message: `${label} must not exceed ${maxGraphemes} characters.`,
      });
    }
  });

export { schemaOfGraphemeLength };
