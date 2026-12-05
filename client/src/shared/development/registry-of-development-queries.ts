import type { DtoOfProject, DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";
import type {
  DtoOfPrototype,
  DtoOfSummaryOfPrototype,
} from "@/shared/api/generated/prototypes/commands";
import type {
  DtoOfLudiiAgentsForGame,
  DtoOfLudiiRegisteredAgent,
  DtoOfQueuedSimulation,
  DtoOfSimulation,
  DtoOfSimulationQueueStatus,
  DtoOfSummaryOfSimulation,
  DtoOfTrial,
} from "@/shared/api/generated/simulations/commands";
import type { DtoOfCatalogueOfVariants } from "@/shared/api/generated/variants/commands";

/** The response data type associated with every query that can be overridden. */
interface DataByIdOfDevelopmentQuery {
  "projects:detail": DtoOfProject;
  "projects:list": DtoOfSummaryOfProject[];
  "prototypes:detail": DtoOfPrototype;
  "prototypes:list": DtoOfSummaryOfPrototype[];
  "simulations:agent-configurations": DtoOfLudiiRegisteredAgent[];
  "simulations:agents-for-variant": DtoOfLudiiAgentsForGame;
  "simulations:detail": DtoOfSimulation;
  "simulations:list-of-variant": DtoOfSimulation[];
  "simulations:queue": DtoOfQueuedSimulation[];
  "simulations:queue-status": DtoOfSimulationQueueStatus;
  "simulations:summary": DtoOfSummaryOfSimulation;
  "simulations:trials": DtoOfTrial[];
  "variants:catalogue": DtoOfCatalogueOfVariants;
}

type IdOfDevelopmentQuery = keyof DataByIdOfDevelopmentQuery;
type DataOfDevelopmentQuery<TIdOfQuery extends IdOfDevelopmentQuery> =
  DataByIdOfDevelopmentQuery[TIdOfQuery];

/**
 * Human-readable labels for the complete query registry.
 * The Record constraint makes adding a query data type without registering its ID a type error.
 */
const REGISTRY_OF_DEVELOPMENT_QUERIES = {
  "projects:detail": "Project detail",
  "projects:list": "Project list",
  "prototypes:detail": "Prototype detail",
  "prototypes:list": "Prototype list",
  "simulations:agent-configurations": "Configurations of selected agents",
  "simulations:agents-for-variant": "Agents compatible with a variant",
  "simulations:detail": "Simulation detail",
  "simulations:list-of-variant": "Simulations of a variant",
  "simulations:queue": "Simulation queue",
  "simulations:queue-status": "Simulation queue status",
  "simulations:summary": "Simulation summary",
  "simulations:trials": "Simulation trials",
  "variants:catalogue": "Variant catalogue",
} satisfies Record<IdOfDevelopmentQuery, string>;

const isIdOfDevelopmentQuery = (idOfQuery: string): idOfQuery is IdOfDevelopmentQuery =>
  Object.hasOwn(REGISTRY_OF_DEVELOPMENT_QUERIES, idOfQuery);

export type { DataByIdOfDevelopmentQuery, DataOfDevelopmentQuery, IdOfDevelopmentQuery };
export { isIdOfDevelopmentQuery, REGISTRY_OF_DEVELOPMENT_QUERIES };
