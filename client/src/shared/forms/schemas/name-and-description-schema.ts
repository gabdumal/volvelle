import { z } from "zod";

import { graphemeLengthSchema } from "@/lib/schemas/grapheme-length-schema";

interface GraphemeLengthRule {
  maxGraphemes: number;
  minGraphemes: number;
}

interface RulesOfNameAndDescription {
  description: GraphemeLengthRule;
  name: GraphemeLengthRule;
}

const createNameAndDescriptionSchema = (
  entityNameInSingular: string,
  rules: RulesOfNameAndDescription,
) =>
  z.object({
    description: graphemeLengthSchema(rules.description, {
      max:
        `The description field of the ${entityNameInSingular} must not exceed ` +
        `${rules.description.maxGraphemes} characters.`,
    }),
    name: z
      .string()
      .trim()
      .pipe(
        graphemeLengthSchema(rules.name, {
          max:
            `The name field of the ${entityNameInSingular} must not exceed ` +
            `${rules.name.maxGraphemes} characters.`,
          min: `The name field of the ${entityNameInSingular} must not be empty.`,
        }),
      ),
  });

type FormValuesOfNameAndDescription = z.infer<
  ReturnType<typeof createNameAndDescriptionSchema>
>;

export type { FormValuesOfNameAndDescription, RulesOfNameAndDescription };
export { createNameAndDescriptionSchema };
