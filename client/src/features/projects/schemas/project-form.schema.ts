import { z } from "zod";

import { definitionsOfProjectDomain } from "@/features/projects/lib/domain-definitions";
import { graphemeCount } from "@/lib/graphemes";

const minimumGraphemesOfName = definitionsOfProjectDomain.name.minGraphemes;
const maximumGraphemesOfName = definitionsOfProjectDomain.name.maxGraphemes;
const maximumGraphemesOfDescription =
  definitionsOfProjectDomain.description.maxGraphemes;

const projectFormSchema = z.object({
  description: z
    .string()
    .refine((value) => graphemeCount(value) <= maximumGraphemesOfDescription, {
      message: `The ${definitionsOfProjectDomain.entityNameInSingular} description cannot exceed ${maximumGraphemesOfDescription} characters.`,
    }),
  name: z
    .string()
    .trim()
    .min(
      minimumGraphemesOfName,
      `The ${definitionsOfProjectDomain.entityNameInSingular} name cannot be empty.`,
    )
    .refine((value) => graphemeCount(value) <= maximumGraphemesOfName, {
      message: `The ${definitionsOfProjectDomain.entityNameInSingular} name cannot exceed ${maximumGraphemesOfName} characters.`,
    }),
});

type ProjectFormValues = z.infer<typeof projectFormSchema>;

export type { ProjectFormValues };
export { projectFormSchema };
