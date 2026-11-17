import type { z } from "zod";

import type { CreateRequestOfProject } from "@/shared/api/tauri";

import { createNameAndDescriptionSchema } from "@/shared/forms/schemas/name-and-description-schema";

import { rulesOfProject } from "../domain/rules-of-project";
import { presentationOfProject } from "../presentation/presentation-of-project";

const formSchemaOfProject = createNameAndDescriptionSchema(
  presentationOfProject.entity.name.singular,
  rulesOfProject,
) satisfies z.ZodType<CreateRequestOfProject>;

type FormValuesOfProject = z.infer<typeof formSchemaOfProject>;

export type { FormValuesOfProject };
export { formSchemaOfProject };
