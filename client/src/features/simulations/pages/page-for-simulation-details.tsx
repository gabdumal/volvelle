import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";

import { useDeleteMutationOfSimulation } from "@/features/simulations/api/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { SectionOfSimulationDetails } from "@/features/simulations/components/section-of-simulation-details";
import { DEFINITION_OF_SIMULATION } from "@/features/simulations/definition-of-simulation";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { PageForResourceDetails } from "@/shared/components/resources/page-for-resource-details";

interface PropsOfPageForSimulationDetails {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  idOfSimulation: string;
  idOfVariant: string;
}

const DESCRIPTION_OF_SIMULATION_DELETION =
  "Deleting this simulation cancels any active execution and permanently removes its trial history. " +
  "This action cannot be undone.";

const PageForSimulationDetails = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  idOfSimulation,
  idOfVariant,
}: PropsOfPageForSimulationDetails) => {
  const { data: simulation } = useSuspenseQuery(queriesOfSimulation.detail(idOfSimulation));
  const deleteMutation = useDeleteMutationOfSimulation();
  const navigate = useNavigate();
  const deleteRecord = async () =>
    await deleteMutation.mutateAsync({ idOfSimulation, idOfVariant });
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
    <PageForResourceDetails
      actions={
        <ActionsForResourceDetail
          deleteRecord={deleteRecord}
          descriptionOfDeletion={DESCRIPTION_OF_SIMULATION_DELETION}
          editLink={
            <Link
              params={{
                idOfProject,
                idOfPrototype,
                idOfSimulation,
                idOfVariant,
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
    >
      <SectionOfSimulationDetails simulation={simulation} />
    </PageForResourceDetails>
  );
};

export { PageForSimulationDetails };
