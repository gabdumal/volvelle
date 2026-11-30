import {
  isLoadErrorOfVariant,
  isNotFoundErrorOfVariant,
} from "@/features/variants/api/api-of-variant";
import { NAMES_OF_VARIANT } from "@/shared/api/generated/variants/names";

const DEFINITION_OF_VARIANT = {
  isLoadError: isLoadErrorOfVariant,
  isNotFoundError: isNotFoundErrorOfVariant,
  names: NAMES_OF_VARIANT,
} as const;

export { DEFINITION_OF_VARIANT };
