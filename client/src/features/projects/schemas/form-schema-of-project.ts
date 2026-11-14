import { z } from "zod";

import type { CreateRequestOfProject } from "@/shared/api/tauri";

import { capitalizeFirst } from "@/lib/capitalize";
import { graphemeLengthSchema } from "@/lib/schemas/grapheme-length-schema";

import { rulesOfProject } from "../domain/rules-of-project";
import { presentationOfProject } from "../presentation/presentation-of-project";

const entityName = presentationOfProject.entity.name.singular;
const capitalizedEntityName = capitalizeFirst(entityName);

const formSchemaOfProject = z.object({
  description: graphemeLengthSchema(rulesOfProject.description, {
    max:
      `${capitalizedEntityName} description cannot exceed ` +
      `${rulesOfProject.description.maxGraphemes} characters.`,
  }),
  name: z
    .string()
    .trim()
    .pipe(
      graphemeLengthSchema(rulesOfProject.name, {
        max:
          `${capitalizedEntityName} name cannot exceed ` +
          `${rulesOfProject.name.maxGraphemes} characters.`,
        min: `The ${entityName} name cannot be empty.`,
      }),
    ),
}) satisfies z.ZodType<CreateRequestOfProject>;

type FormValuesOfProject = z.infer<typeof formSchemaOfProject>;

export type { FormValuesOfProject };
export { formSchemaOfProject };
