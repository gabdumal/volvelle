import { Link } from "@tanstack/react-router";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/data-access/definition-of-simulation";
import { NotFoundEntityState } from "@/shared/components/feedback/states/not-found-entity-state";

interface PropsOfNotFoundSimulationState {
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
}

const NotFoundSimulationState = ({
  idOfProject,
  idOfPrototype,
  idOfVariant,
}: PropsOfNotFoundSimulationState) => (
  <NotFoundEntityState
    linkToList={
      <Link
        params={{ idOfProject, idOfPrototype, idOfVariant }}
        to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant"
      />
    }
    namesOfEntity={DEFINITION_OF_SIMULATION.names}
    returnToLabel="variant"
  />
);

export { NotFoundSimulationState };
export type { PropsOfNotFoundSimulationState };
