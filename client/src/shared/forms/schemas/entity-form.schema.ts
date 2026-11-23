import { graphemeCount } from "@shared/lib/graphemes";
import { z } from "zod";

const createSchemaOfEntityDetails = (
  singularName: string,
  rules: {
    name: { minGraphemes: number; maxGraphemes: number };
    description: { minGraphemes: number; maxGraphemes: number };
  },
) =>
  z.object({
    description: z.string().superRefine((value, context) => {
      const count = graphemeCount(value);
      if (count > rules.description.maxGraphemes) {
        context.addIssue({
          code: "custom",
          message: `The description field of the ${singularName} must not exceed ${rules.description.maxGraphemes} characters.`,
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
            message: `The name field of the ${singularName} must not be empty.`,
          });
        }
        if (count > rules.name.maxGraphemes) {
          context.addIssue({
            code: "custom",
            message: `The name field of the ${singularName} must not exceed ${rules.name.maxGraphemes} characters.`,
          });
        }
      }),
  });

export { createSchemaOfEntityDetails };
