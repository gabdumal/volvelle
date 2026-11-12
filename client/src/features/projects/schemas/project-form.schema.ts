import { z } from "zod";

import { definitionsOfProject } from "@/features/projects/lib/definitions";
import { graphemeCount } from "@/lib/graphemes";

const minimumGraphemesOfName = definitionsOfProject.fields.name.minGraphemes;
const maximumGraphemesOfName = definitionsOfProject.fields.name.maxGraphemes;
const maximumGraphemesOfDescription =
  definitionsOfProject.fields.description.maxGraphemes;

const projectFormSchema = z.object({
  description: z
    .string()
    .refine((value) => graphemeCount(value) <= maximumGraphemesOfDescription, {
      message: `The ${definitionsOfProject.entityNameInSingular} description cannot exceed ${maximumGraphemesOfDescription} characters.`,
    }),
  name: z
    .string()
    .trim()
    .min(
      minimumGraphemesOfName,
      `The ${definitionsOfProject.entityNameInSingular} name cannot be empty.`,
    )
    .refine((value) => graphemeCount(value) <= maximumGraphemesOfName, {
      message: `The ${definitionsOfProject.entityNameInSingular} name cannot exceed ${maximumGraphemesOfName} characters.`,
    }),
});

type ProjectFormValues = z.infer<typeof projectFormSchema>;

export type { ProjectFormValues };
export { projectFormSchema };
