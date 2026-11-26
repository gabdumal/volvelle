import { z } from "zod";

import { countGraphemes } from "@/shared/lib/strings";

interface RuleOfGraphemeLength {
  maxGraphemes: number;
  minGraphemes: number;
}

const createEntityNameSchema = (entityName: string, rules: RuleOfGraphemeLength) =>
  z.string().refine((value) => {
    const graphemeCount = countGraphemes(value.trim());
    return graphemeCount >= rules.minGraphemes && graphemeCount <= rules.maxGraphemes;
  }, `${entityName} names must contain between ${rules.minGraphemes} and ${rules.maxGraphemes} graphemes.`);

export { createEntityNameSchema };
