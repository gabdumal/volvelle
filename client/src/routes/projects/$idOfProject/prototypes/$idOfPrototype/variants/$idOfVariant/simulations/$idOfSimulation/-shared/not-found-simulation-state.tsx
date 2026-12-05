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
    namesOfEntity={DEFINITION_OF_SIMULATION.names}
    returnToParent={{
      nameOfParent: "variant",
      renderLinkToParent: (
        <Link
          params={{ idOfProject, idOfPrototype, idOfVariant }}
          search={(previous) => ({ ...previous, tab: "variants" })}
          to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant"
        />
      ),
    }}
  />
);

export { NotFoundSimulationState };
