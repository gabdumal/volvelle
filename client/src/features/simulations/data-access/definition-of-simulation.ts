import {
  isLoadErrorOfSimulation,
  isNotFoundErrorOfSimulation,
} from "@/features/simulations/data-access/api-of-simulation";
import { NAMES_OF_SIMULATION } from "@/shared/api/generated/simulations/names";

const DEFINITION_OF_SIMULATION = {
  isLoadError: isLoadErrorOfSimulation,
  isNotFoundError: isNotFoundErrorOfSimulation,
  names: NAMES_OF_SIMULATION,
} as const;

export { DEFINITION_OF_SIMULATION };
