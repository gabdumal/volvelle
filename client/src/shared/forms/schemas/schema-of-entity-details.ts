import { z } from "zod";

import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
import { graphemeCount } from "@/shared/lib/graphemes";

const createSchemaOfEntityDetails = (definition: DefinitionOfEntity) => {
  const nameOfEntityInSingular = getNameOfEntity(definition);
  const { rules } = definition;

  return z.object({
    description: z.string().superRefine((value, context) => {
      const count = graphemeCount(value);
      if (count > rules.description.maxGraphemes) {
        context.addIssue({
          code: "custom",
          message: `The description field of the ${nameOfEntityInSingular} must not exceed ${rules.description.maxGraphemes} characters.`,
        });
      }
    }),
    name: z
      .string()
      .trim()
      .superRefine((value, context) => {
        const count = graphemeCount(value);
        if (count < rules.name.minGraphemes) {
          context.addIssue({
            code: "custom",
            message: `The name field of the ${nameOfEntityInSingular} must not be empty.`,
          });
        }
        if (count > rules.name.maxGraphemes) {
          context.addIssue({
            code: "custom",
            message: `The name field of the ${nameOfEntityInSingular} must not exceed ${rules.name.maxGraphemes} characters.`,
          });
        }
      }),
  });
};

export { createSchemaOfEntityDetails };
