import { z } from "zod";

import type { SchemasOfDevelopmentQueries } from "@/shared/development/types-of-development-scenarios";

import { SCHEMA_OF_MACHINE_SETTINGS } from "@/features/machine/data-access/schemas-of-machine-settings";
import {
  SCHEMA_OF_PROJECT_DETAILS,
  SCHEMA_OF_PROJECT_LIST,
} from "@/features/projects/data-access/schemas-of-project";
import {
  SCHEMA_OF_PROTOTYPE_DETAILS,
  SCHEMA_OF_PROTOTYPE_LIST,
} from "@/features/prototypes/data-access/schemas-of-prototype";
import {
  SCHEMA_OF_LUDII_REGISTERED_AGENT,
  SCHEMA_OF_SIMULATION_CREATION_REQUIREMENTS,
  SCHEMA_OF_SIMULATION_DETAILS,
  SCHEMA_OF_SIMULATION_IN_QUEUE,
  SCHEMA_OF_SIMULATION_IN_VARIANT_LIST,
  SCHEMA_OF_SIMULATION_QUEUE_STATUS,
  SCHEMA_OF_SIMULATION_SUMMARY,
  SCHEMA_OF_TRIAL_IN_SIMULATION_LIST,
} from "@/features/simulations/data-access/schemas-of-simulation";
import {
  SCHEMA_OF_PROTOTYPE_CONFIGURATION,
  SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS,
  SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST,
} from "@/features/variants/data-access/schemas-of-variant";

const SCHEMAS_OF_DEVELOPMENT_QUERIES = {
  "machine:settings": SCHEMA_OF_MACHINE_SETTINGS,
  "projects:detail": SCHEMA_OF_PROJECT_DETAILS,
  "projects:list": SCHEMA_OF_PROJECT_LIST,
  "prototypes:detail": SCHEMA_OF_PROTOTYPE_DETAILS,
  "prototypes:list": SCHEMA_OF_PROTOTYPE_LIST,
  "simulations:agent-configurations": z.array(SCHEMA_OF_LUDII_REGISTERED_AGENT),
  "simulations:creation-requirements": SCHEMA_OF_SIMULATION_CREATION_REQUIREMENTS,
  "simulations:detail": SCHEMA_OF_SIMULATION_DETAILS,
  "simulations:list": z.array(SCHEMA_OF_SIMULATION_IN_VARIANT_LIST),
  "simulations:queue": z.array(SCHEMA_OF_SIMULATION_IN_QUEUE),
  "simulations:queue-status": SCHEMA_OF_SIMULATION_QUEUE_STATUS,
  "simulations:summary": SCHEMA_OF_SIMULATION_SUMMARY,
  "simulations:trials": z.array(SCHEMA_OF_TRIAL_IN_SIMULATION_LIST),
  "variants:creation-requirements": SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS,
  "variants:list": z.array(SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST),
  "variants:prototype-configuration": SCHEMA_OF_PROTOTYPE_CONFIGURATION,
} satisfies SchemasOfDevelopmentQueries;

export { SCHEMAS_OF_DEVELOPMENT_QUERIES };
