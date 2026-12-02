import { Link } from "@tanstack/react-router";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/definition-of-simulation";
import { PageForNotFoundEntity } from "@/shared/components/feedback/not-found/page-for-not-found-entity";

interface PropsOfPageForNotFoundSimulation {
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
}

const PageForNotFoundSimulation = ({
  idOfProject,
  idOfPrototype,
  idOfVariant,
}: PropsOfPageForNotFoundSimulation) => (
  <PageForNotFoundEntity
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

export { PageForNotFoundSimulation };
