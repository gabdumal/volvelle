import { z } from "zod";

import { countGraphemes } from "@/shared/lib/strings";

interface RuleOfGraphemeLength {
  maxGraphemes: number;
  minGraphemes: number;
}

const createSchemaOfEntityName = (nameOfEntity: string, rules: RuleOfGraphemeLength) =>
  z.string().refine((value) => {
    const countOfGraphemes = countGraphemes(value.trim());
    return countOfGraphemes >= rules.minGraphemes && countOfGraphemes <= rules.maxGraphemes;
  }, `${nameOfEntity} names must contain between ${rules.minGraphemes} and ${rules.maxGraphemes} graphemes.`);

export { createSchemaOfEntityName };
