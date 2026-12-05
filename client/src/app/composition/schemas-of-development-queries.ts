import { z } from "zod";

import type { SchemasOfDevelopmentQueries } from "@/shared/development/types-of-development-scenarios";

import {
  SCHEMA_OF_PROJECT,
  SCHEMA_OF_PROJECT_LIST,
} from "@/features/projects/data-access/schemas-of-project";
import {
  SCHEMA_OF_PROTOTYPE,
  SCHEMA_OF_PROTOTYPE_LIST,
} from "@/features/prototypes/data-access/schemas-of-prototype";
import {
  SCHEMA_OF_LUDII_AGENTS_FOR_GAME,
  SCHEMA_OF_LUDII_REGISTERED_AGENT,
  SCHEMA_OF_QUEUED_SIMULATION,
  SCHEMA_OF_SIMULATION,
  SCHEMA_OF_SIMULATION_QUEUE_STATUS,
  SCHEMA_OF_SIMULATION_SUMMARY,
  SCHEMA_OF_TRIAL,
} from "@/features/simulations/data-access/schemas-of-simulation";
import { SCHEMA_OF_CATALOGUE_OF_VARIANTS } from "@/features/variants/data-access/schemas-of-variant";

const SCHEMAS_OF_DEVELOPMENT_QUERIES = {
  "projects:detail": SCHEMA_OF_PROJECT,
  "projects:list": SCHEMA_OF_PROJECT_LIST,
  "prototypes:detail": SCHEMA_OF_PROTOTYPE,
  "prototypes:list": SCHEMA_OF_PROTOTYPE_LIST,
  "simulations:agent-configurations": z.array(SCHEMA_OF_LUDII_REGISTERED_AGENT),
  "simulations:agents-for-variant": SCHEMA_OF_LUDII_AGENTS_FOR_GAME,
  "simulations:detail": SCHEMA_OF_SIMULATION,
  "simulations:list-of-variant": z.array(SCHEMA_OF_SIMULATION),
  "simulations:queue": z.array(SCHEMA_OF_QUEUED_SIMULATION),
  "simulations:queue-status": SCHEMA_OF_SIMULATION_QUEUE_STATUS,
  "simulations:summary": SCHEMA_OF_SIMULATION_SUMMARY,
  "simulations:trials": z.array(SCHEMA_OF_TRIAL),
  "variants:catalogue": SCHEMA_OF_CATALOGUE_OF_VARIANTS,
} satisfies SchemasOfDevelopmentQueries;

export { SCHEMAS_OF_DEVELOPMENT_QUERIES };
