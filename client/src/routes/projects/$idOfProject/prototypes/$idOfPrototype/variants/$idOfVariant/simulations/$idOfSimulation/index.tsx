import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";

import type { ResponseOfSimulationDetails } from "@/shared/api/generated/simulations/commands";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/data-access/definition-of-simulation";
import { useDeleteMutationOfSimulation } from "@/features/simulations/data-access/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { parseConfigurationOfSimulation } from "@/features/simulations/data-access/schemas-of-simulation";
import {
  capabilitiesOfSimulationStatus,
  isActiveStatusOfSimulation,
} from "@/features/simulations/model/status-of-simulation";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { StateOfMissingVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/state-of-missing-variant";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { SectionOfParticipantsOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-participants-of-simulation";
import { SectionOfSimulationConfiguration } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-configuration";
import { SectionOfSimulationOutcomes } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-outcomes";
import { SectionOfSimulationProgress } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-progress";
import { SectionOfSimulationStatus } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-status";
import { useSimulationDetails } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/use-simulation-details";
import { Route as RouteOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/route";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { Feedback } from "@/shared/components/feedback/feedback";
import { Page } from "@/shared/components/layout/page";
import { ActionsOfDetailsOfResource } from "@/shared/components/resources/actions-of-details-of-resource";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { EntryOfDescriptionList } from "@/shared/components/resources/list-of-description-entries";
import { SectionOfDetailsOfResource } from "@/shared/components/resources/section-of-details-of-resource";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfPageToViewSimulationDetails {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  simulation: ResponseOfSimulationDetails;
}

const DESCRIPTION_OF_SIMULATION_DELETION =
  "Only completed, cancelled, or failed simulations can be deleted. Pause and cancel unfinished work first. This permanently removes its trial history.";

const PageToViewSimulationDetails = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  simulation,
}: PropsOfPageToViewSimulationDetails) => {
  const {
    errorOfLifecycleAction,
    handleCancel,
    handlePause,
    handleResume,
    isPendingMutation,
    progressQuery,
    retryProgress,
    retrySummary,
    retryTrials,
    summaryQuery,
    trialsQuery,
  } = useSimulationDetails(simulation);
  const configuration = parseConfigurationOfSimulation(simulation.configurationJson);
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
      search: (previous) => ({ ...previous, tab: "variants" }),
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
    });
  };

  return (
    <Page
      actions={
        <ActionsOfDetailsOfResource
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
              search={(previous) => ({ ...previous, tab: "variants" })}
              to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit"
            />
          }
          isDeleting={deleteMutation.isPending}
          isDisabled={!capabilitiesOfSimulationStatus(simulation.status).canDelete}
          nameOfRecord={simulation.name}
          namesOfEntity={DEFINITION_OF_SIMULATION.names}
          onSuccess={handleDeleteSuccess}
        />
      }
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current={simulation.name} />}
      title={simulation.name}
      width="full"
    >
      <SectionOfSimulationStatus
        errorOfLifecycleAction={errorOfLifecycleAction}
        isPending={isPendingMutation}
        onCancel={handleCancel}
        onPause={handlePause}
        onResume={handleResume}
        simulation={simulation}
      />

      {typeof simulation.messageOfFailure === "string" &&
      simulation.messageOfFailure.length > EMPTY ? (
        <Feedback
          assertive
          border="simple"
          description="The simulation terminated with an error."
          error={simulation.messageOfFailure}
          headingLevel="h2"
          title="Simulation failure"
          tone="destructive"
        />
      ) : null}

      <SectionOfDetailsOfResource notes={simulation.notes}>
        <EntryOfDescriptionList term="Created">
          <time dateTime={simulation.createdAt}>
            {new Date(simulation.createdAt).toLocaleString()}
          </time>
        </EntryOfDescriptionList>
      </SectionOfDetailsOfResource>

      <SectionOfSimulationProgress
        countOfTrialsRequested={simulation.countOfTrialsRequested}
        onRetry={retryProgress}
        query={isActiveStatusOfSimulation(simulation.status) ? progressQuery : summaryQuery}
      />

      <SectionOfSimulationConfiguration
        configuration={configuration}
        countOfTrialsRequested={simulation.countOfTrialsRequested}
      />

      <SectionOfParticipantsOfSimulation configurationOfSimulation={configuration} />

      <SectionOfSimulationOutcomes
        idOfSimulation={simulation.id}
        onRetryResults={retrySummary}
        onRetryTrials={retryTrials}
        queryOfResults={summaryQuery}
        queryOfTrials={trialsQuery}
        status={simulation.status}
      />
    </Page>
  );
};

const ViewOfSimulationDetails = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { idOfSimulation } = RouteOfSimulation.useParams();
  const queryOfSimulation = useSuspenseQuery(queriesOfSimulation.detail(idOfSimulation));
  const { project, prototype, variant } = useVariantRouteContext({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });
  const { data: simulation } = queryOfSimulation;

  if (typeof variant === "undefined") {
    return (
      <Page contentLayout="centered">
        <StateOfMissingVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
      </Page>
    );
  }

  return (
    <PageToViewSimulationDetails
      ancestors={createAncestorsOfVariant(project, prototype, {
        id: variant.id,
        label: labelOfVariant(variant),
      })}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      simulation={simulation}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/",
)({
  component: ViewOfSimulationDetails,
});

export { Route };
