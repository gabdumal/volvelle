import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";
import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { useDeleteMutationOfSimulation } from "@/features/simulations/api/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { SectionOfSimulationDetails } from "@/features/simulations/components/section-of-simulation-details";
import { DEFINITION_OF_SIMULATION } from "@/features/simulations/definition-of-simulation";
import { BreadcrumbsOfVariant } from "@/features/variants/navigation/breadcrumbs-of-variant";
import { Page } from "@/shared/components/layout/page";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";

interface PropsOfPageForSimulationDetails {
  idOfSimulation: string;
  project: DtoOfProject;
  prototype: DtoOfPrototype;
  variant: DtoOfVariant;
}

const DESCRIPTION_OF_SIMULATION_DELETION =
  "Deleting this simulation cancels any active execution and permanently removes its trial history. " +
  "This action cannot be undone.";

const PageForSimulationDetails = ({
  idOfSimulation,
  project,
  prototype,
  variant,
}: PropsOfPageForSimulationDetails) => {
  const { data: simulation } = useSuspenseQuery(queriesOfSimulation.detail(idOfSimulation));
  const deleteMutation = useDeleteMutationOfSimulation();
  const navigate = useNavigate();
  const deleteRecord = async () =>
    await deleteMutation.mutateAsync({ idOfSimulation, idOfVariant: variant.id });
  const handleDeleteSuccess = async () => {
    await navigate({
      params: {
        idOfProject: project.id,
        idOfPrototype: prototype.id,
        idOfVariant: variant.id,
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
                idOfProject: project.id,
                idOfPrototype: prototype.id,
                idOfSimulation,
                idOfVariant: variant.id,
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
      breadcrumbs={
        <BreadcrumbsOfVariant
          current={simulation.name}
          project={project}
          prototype={prototype}
          variant={variant}
        />
      }
      subtitle="Trial execution and results."
      title={simulation.name}
      width="full"
    >
      <SectionOfSimulationDetails simulation={simulation} />
    </Page>
  );
};

export { PageForSimulationDetails };
