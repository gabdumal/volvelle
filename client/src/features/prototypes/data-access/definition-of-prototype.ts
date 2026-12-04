import {
  isLoadErrorOfPrototype,
  isNotFoundErrorOfPrototype,
} from "@/features/prototypes/data-access/api-of-prototype";
import { NAMES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/names";

const DEFINITION_OF_PROTOTYPE = {
  isLoadError: isLoadErrorOfPrototype,
  isNotFoundError: isNotFoundErrorOfPrototype,
  names: NAMES_OF_PROTOTYPE,
} as const;

export { DEFINITION_OF_PROTOTYPE };
