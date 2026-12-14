import type { ResponseOfMachineSettings_Serialize } from "@/shared/api/generated/machine/commands";
import type {
  ProjectInListOfProjects,
  ResponseOfProjectDetails,
} from "@/shared/api/generated/projects/commands";
import type {
  PrototypeInProjectList,
  ResponseOfPrototypeDetails,
} from "@/shared/api/generated/prototypes/commands";
import type {
  LudiiAgentsForGame,
  LudiiRegisteredAgent_Serialize,
  ResponseOfSimulationDetails_Serialize,
  ResponseOfSimulationQueueStatus_Serialize,
  ResponseOfSimulationSummary_Serialize,
  SimulationInQueue_Serialize,
  SimulationInVariantList_Serialize,
  TrialInSimulationList_Serialize,
} from "@/shared/api/generated/simulations/commands";
import type {
  ResponseOfPrototypeConfiguration_Serialize,
  ResponseOfVariantCreationRequirements_Serialize,
  VariantInPrototypeList_Serialize,
} from "@/shared/api/generated/variants/commands";

/** The response data type associated with every query that can be overridden. */
interface DataByIdOfDevelopmentQuery {
  "machine:settings": ResponseOfMachineSettings_Serialize;
  "projects:detail": ResponseOfProjectDetails;
  "projects:list": ProjectInListOfProjects[];
  "prototypes:detail": ResponseOfPrototypeDetails;
  "prototypes:list": PrototypeInProjectList[];
  "simulations:agent-configurations": LudiiRegisteredAgent_Serialize[];
  "simulations:creation-requirements": Pick<
    LudiiAgentsForGame,
    "countOfPlayers" | "registeredAgentNames"
  >;
  "simulations:detail": ResponseOfSimulationDetails_Serialize;
  "simulations:list": SimulationInVariantList_Serialize[];
  "simulations:queue": SimulationInQueue_Serialize[];
  "simulations:queue-status": ResponseOfSimulationQueueStatus_Serialize;
  "simulations:summary": ResponseOfSimulationSummary_Serialize;
  "simulations:trials": TrialInSimulationList_Serialize[];
  "variants:creation-requirements": ResponseOfVariantCreationRequirements_Serialize;
  "variants:list": VariantInPrototypeList_Serialize[];
  "variants:prototype-configuration": ResponseOfPrototypeConfiguration_Serialize;
}

type IdOfDevelopmentQuery = keyof DataByIdOfDevelopmentQuery;
type DataOfDevelopmentQuery<TIdOfQuery extends IdOfDevelopmentQuery> =
  DataByIdOfDevelopmentQuery[TIdOfQuery];

/**
 * Human-readable labels for the complete query registry.
 * The Record constraint makes adding a query data type without registering its ID a type error.
 */
const REGISTRY_OF_DEVELOPMENT_QUERIES = {
  "machine:settings": "Machine capabilities and Trial-slot settings",
  "projects:detail": "Project detail",
  "projects:list": "Project list",
  "prototypes:detail": "Prototype detail",
  "prototypes:list": "Prototype list",
  "simulations:agent-configurations": "Configuration details of selected agents",
  "simulations:creation-requirements": "Simulation creation requirements",
  "simulations:detail": "Simulation detail",
  "simulations:list": "Simulation list",
  "simulations:queue": "Simulation queue",
  "simulations:queue-status": "Simulation queue status",
  "simulations:summary": "Simulation summary",
  "simulations:trials": "Simulation trials",
  "variants:creation-requirements": "Variant creation requirements",
  "variants:list": "Variant list",
  "variants:prototype-configuration": "Prototype configuration reference",
} satisfies Record<IdOfDevelopmentQuery, string>;

const isIdOfDevelopmentQuery = (idOfQuery: string): idOfQuery is IdOfDevelopmentQuery =>
  Object.hasOwn(REGISTRY_OF_DEVELOPMENT_QUERIES, idOfQuery);

export type { DataByIdOfDevelopmentQuery, DataOfDevelopmentQuery, IdOfDevelopmentQuery };
export { isIdOfDevelopmentQuery, REGISTRY_OF_DEVELOPMENT_QUERIES };
