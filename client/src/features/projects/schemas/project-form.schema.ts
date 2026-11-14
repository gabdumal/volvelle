import { z } from "zod";

import type { CreateProjectRequest } from "@/shared/api/tauri";

import { rulesOfProject } from "@/features/projects/domain/rules";
import { presentationOfProject } from "@/features/projects/presentation/presentation";
import { capitalizeFirst } from "@/lib/capitalize";
import { graphemeCount } from "@/lib/graphemes";

const projectFormSchema = z.object({
  description: z
    .string()
    .refine(
      (value) =>
        graphemeCount(value) <= rulesOfProject.description.maxGraphemes,
      {
        message: `${capitalizeFirst(presentationOfProject.entity.name.singular)} description cannot exceed ${rulesOfProject.description.maxGraphemes} characters.`,
      },
    ),
  name: z
    .string()
    .trim()
    .refine(
      (value) => graphemeCount(value) >= rulesOfProject.name.minGraphemes,
      {
        message: `The ${presentationOfProject.entity.name.singular} name cannot be empty.`,
      },
    )
    .refine(
      (value) => graphemeCount(value) <= rulesOfProject.name.maxGraphemes,
      {
        message: `${capitalizeFirst(presentationOfProject.entity.name.singular)} name cannot exceed ${rulesOfProject.name.maxGraphemes} characters.`,
      },
    ),
}) satisfies z.ZodType<CreateProjectRequest>;

type ProjectFormValues = z.infer<typeof projectFormSchema>;

export type { ProjectFormValues };
export { projectFormSchema };
