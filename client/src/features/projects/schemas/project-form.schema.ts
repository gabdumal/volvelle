import { z } from "zod";

import { projectDomainDefinitions } from "@/features/projects/lib/project-domain-definitions";
import { graphemeCount } from "@/lib/graphemes";

const maximumGraphemesOfName =
  projectDomainDefinitions.name.maxGraphemes;
const maximumGraphemesOfDescription =
  projectDomainDefinitions.description.maxGraphemes;

const projectFormSchema = z.object({
  description: z.string().refine(
    (value) => graphemeCount(value) <= maximumGraphemesOfDescription,
    {
      message: `${projectDomainDefinitions.entityName} description cannot exceed ${maximumGraphemesOfDescription} characters.`,
    },
  ),
  name: z
    .string()
    .trim()
    .min(1, `${projectDomainDefinitions.entityName} name is required.`)
    .refine((value) => graphemeCount(value) <= maximumGraphemesOfName, {
      message: `${projectDomainDefinitions.entityName} name cannot exceed ${maximumGraphemesOfName} characters.`,
    }),
});

type ProjectFormValues = z.infer<typeof projectFormSchema>;

export type { ProjectFormValues };
export { projectFormSchema };
