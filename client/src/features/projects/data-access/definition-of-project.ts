import {
  isLoadErrorOfProject,
  isNotFoundErrorOfProject,
} from "@/features/projects/data-access/api-of-project";
import { NAMES_OF_PROJECT } from "@/shared/api/generated/projects/names";

const DEFINITION_OF_PROJECT = {
  isLoadError: isLoadErrorOfProject,
  isNotFoundError: isNotFoundErrorOfProject,
  names: NAMES_OF_PROJECT,
} as const;

export { DEFINITION_OF_PROJECT };
