import { z } from "zod";

import type { CreateRequestOfProject } from "@/shared/api/tauri";

import { graphemeLengthSchema } from "@/lib/schemas/grapheme-length-schema";

import { rulesOfProject } from "../domain/rules-of-project";
import { presentationOfProject } from "../presentation/presentation-of-project";

const entityName = presentationOfProject.entity.name.singular;

const formSchemaOfProject = z.object({
  description: graphemeLengthSchema(rulesOfProject.description, {
    max:
      `The description field of the ${entityName} must not exceed ` +
      `${rulesOfProject.description.maxGraphemes} characters.`,
  }),
  name: z
    .string()
    .trim()
    .pipe(
      graphemeLengthSchema(rulesOfProject.name, {
        max:
          `The name field of the ${entityName} must not exceed ` +
          `${rulesOfProject.name.maxGraphemes} characters.`,
        min: `The name field of the ${entityName} must not be empty.`,
      }),
    ),
}) satisfies z.ZodType<CreateRequestOfProject>;

type FormValuesOfProject = z.infer<typeof formSchemaOfProject>;

export type { FormValuesOfProject };
export { formSchemaOfProject };
