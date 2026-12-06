import { Link } from "@tanstack/react-router";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/data-access/definition-of-simulation";
import { StateOfMissingEntity } from "@/shared/components/feedback/states/state-of-missing-entity";

interface PropsOfStateOfMissingSimulation {
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
}

const StateOfMissingSimulation = ({
  idOfProject,
  idOfPrototype,
  idOfVariant,
}: PropsOfStateOfMissingSimulation) => (
  <StateOfMissingEntity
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

export { StateOfMissingSimulation };
