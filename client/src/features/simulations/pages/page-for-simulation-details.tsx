import { Link, useNavigate } from "@tanstack/react-router";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/data-access/definition-of-simulation";
import { useDeleteMutationOfSimulation } from "@/features/simulations/data-access/mutations-of-simulation";
import { SectionOfSimulationDetails } from "@/features/simulations/views/section-of-simulation-details";
import { Page } from "@/shared/components/layout/page";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";

interface PropsOfPageForSimulationDetails {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  simulation: DtoOfSimulation;
}

const DESCRIPTION_OF_SIMULATION_DELETION =
  "Deleting this simulation cancels any active execution and permanently removes its trial history. " +
  "This action cannot be undone.";

const PageForSimulationDetails = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  simulation,
}: PropsOfPageForSimulationDetails) => {
  const deleteMutation = useDeleteMutationOfSimulation();
  const { idOfVariant } = simulation;
  const navigate = useNavigate();
  const deleteRecord = async () =>
    await deleteMutation.mutateAsync({
      idOfSimulation: simulation.id,
      idOfVariant: simulation.idOfVariant,
    });
  const handleDeleteSuccess = async () => {
    await navigate({
      params: {
        idOfProject,
        idOfPrototype,
        idOfVariant,
      },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
    });
  };

  return (
    <Page
      actions={
        <ActionsForResourceDetail
          deleteRecord={deleteRecord}
          descriptionOfDeletion={DESCRIPTION_OF_SIMULATION_DELETION}
          editLink={
            <Link
              params={{
                idOfProject,
                idOfPrototype,
                idOfSimulation: simulation.id,
                idOfVariant: simulation.idOfVariant,
              }}
              to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit"
            />
          }
          isDeleting={deleteMutation.isPending}
          nameOfRecord={simulation.name}
          namesOfEntity={DEFINITION_OF_SIMULATION.names}
          onSuccess={handleDeleteSuccess}
        />
      }
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current={simulation.name} />}
      title={simulation.name}
      width="full"
    >
      <SectionOfSimulationDetails simulation={simulation} />
    </Page>
  );
};

export { PageForSimulationDetails };
