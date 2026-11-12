import { z } from "zod";

import { definitionsOfProject } from "@/features/projects/lib/definitions";
import { capitalizeFirst } from "@/lib/capitalize";
import { graphemeCount } from "@/lib/graphemes";

const minimumGraphemesOfName =
  definitionsOfProject.entity.fields.name.minGraphemes;
const maximumGraphemesOfName =
  definitionsOfProject.entity.fields.name.maxGraphemes;
const maximumGraphemesOfDescription =
  definitionsOfProject.entity.fields.description.maxGraphemes;

const projectFormSchema = z.object({
  [definitionsOfProject.entity.fields.description.name]: z
    .string()
    .refine((value) => graphemeCount(value) <= maximumGraphemesOfDescription, {
      message: `${capitalizeFirst(definitionsOfProject.entity.name.singular)} ${definitionsOfProject.entity.fields.description.name} cannot exceed ${maximumGraphemesOfDescription} characters.`,
    }),
  [definitionsOfProject.entity.fields.name.name]: z
    .string()
    .trim()
    .min(
      minimumGraphemesOfName,
      `The ${definitionsOfProject.entity.name.singular} ${definitionsOfProject.entity.fields.name.name} cannot be empty.`,
    )
    .refine((value) => graphemeCount(value) <= maximumGraphemesOfName, {
      message: `${capitalizeFirst(definitionsOfProject.entity.name.singular)} ${definitionsOfProject.entity.fields.name.name} cannot exceed ${maximumGraphemesOfName} characters.`,
    }),
});

type ProjectFormValues = z.infer<typeof projectFormSchema>;

export type { ProjectFormValues };
export { projectFormSchema };
