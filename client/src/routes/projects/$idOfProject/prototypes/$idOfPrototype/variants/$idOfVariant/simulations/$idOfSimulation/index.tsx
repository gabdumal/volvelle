import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";

import type { ResponseOfSimulationDetails } from "@/shared/api/generated/simulations/commands";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/data-access/definition-of-simulation";
import { useDeleteMutationOfSimulation } from "@/features/simulations/data-access/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { parseConfigurationOfSimulation } from "@/features/simulations/data-access/schemas-of-simulation";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { StateOfMissingVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/state-of-missing-variant";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { SectionOfSimulationConfiguration } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-configuration";
import { SectionOfSimulationPlayerAssignments } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-player-assignments";
import { SectionOfSimulationStatus } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-status";
import { SectionOfSimulationSummary } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-summary";
import { SectionOfSimulationTrialHistory } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-trial-history";
import { useSimulationDetails } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/use-simulation-details";
import { Route as RouteOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/route";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { Page } from "@/shared/components/layout/page";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { EntryOfDescriptionList } from "@/shared/components/resources/list-of-description-entries";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";
import { EMPTY } from "@/shared/lib/utils";
import { throwIfQueryHasError } from "@/shared/query/throw-if-query-has-error";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

interface PropsOfPageForSimulationDetails {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  onRetryPageData: () => Promise<void>;
  refreshErrorOfPageData: Error | null;
  simulation: ResponseOfSimulationDetails;
}

const DESCRIPTION_OF_SIMULATION_DELETION =
  "Deleting this simulation cancels any active execution and permanently removes its trial history. This action cannot be undone.";

const PageForSimulationDetails = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  onRetryPageData,
  refreshErrorOfPageData,
  simulation,
}: PropsOfPageForSimulationDetails) => {
  const {
    errorOfLifecycleAction,
    handleForceStop,
    handlePause,
    handleResume,
    handleStop,
    isPendingMutation,
    retrySummary,
    retryTrials,
    stateOfSummary,
    stateOfTrials,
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
      {refreshErrorOfPageData === null ? null : (
        <DataRefreshWarning
          description="The latest simulation or related project information could not be loaded. Previously loaded information remains available and may be out of date."
          error={refreshErrorOfPageData}
          headingLevel="h2"
          onRetry={onRetryPageData}
        />
      )}
      <SectionOfSimulationStatus
        errorOfLifecycleAction={errorOfLifecycleAction}
        isPending={isPendingMutation}
        onForceStop={handleForceStop}
        onPause={handlePause}
        onResume={handleResume}
        onStop={handleStop}
        simulation={simulation}
      />

      {typeof simulation.messageOfFailure === "string" &&
      simulation.messageOfFailure.length > EMPTY ? (
        <ErrorAlert
          announcement="none"
          description="The simulation terminated with an error."
          error={simulation.messageOfFailure}
          headingLevel="h2"
          title="Simulation failure"
        />
      ) : null}

      <SectionOfResourceDetails notes={simulation.notes}>
        <EntryOfDescriptionList term="Created">
          <time dateTime={simulation.createdAt}>
            {new Date(simulation.createdAt).toLocaleString()}
          </time>
        </EntryOfDescriptionList>
      </SectionOfResourceDetails>

      <SectionOfSimulationSummary
        countOfTrialsRequested={simulation.countOfTrialsRequested}
        onRetry={retrySummary}
        stateOfSummary={stateOfSummary}
      />

      <SectionOfSimulationConfiguration
        configuration={configuration}
        countOfTrialsRequested={simulation.countOfTrialsRequested}
      />

      <SectionOfSimulationPlayerAssignments configuration={configuration} />
      <SectionOfSimulationTrialHistory onRetry={retryTrials} stateOfTrials={stateOfTrials} />
    </Page>
  );
};

const RouteViewForSimulationDetails = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { idOfSimulation } = RouteOfSimulation.useParams();
  const queryOfSimulation = useSuspenseQuery(queriesOfSimulation.detail(idOfSimulation));
  const { project, prototype, refreshErrorOfContext, retryContext, variant } =
    useVariantRouteContext({
      idOfProject,
      idOfPrototype,
      idOfVariant,
    });
  const refreshErrorOfSimulation = throwIfQueryHasError(
    queryOfSimulation,
    DEFINITION_OF_SIMULATION.isNotFoundError,
  );
  const refreshErrorOfPageData = refreshErrorOfSimulation ?? refreshErrorOfContext;
  const { data: simulation } = queryOfSimulation;
  const retryPageData = async (): Promise<void> => {
    await Promise.all([queryOfSimulation.refetch({ throwOnError: true }), retryContext()]);
  };

  if (typeof variant === "undefined") {
    return (
      <PageWithCenteredContent>
        <StateOfMissingVariant idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
      </PageWithCenteredContent>
    );
  }

  return (
    <PageForSimulationDetails
      ancestors={createAncestorsOfVariant(project, prototype, {
        id: variant.id,
        label: labelOfVariant(variant),
      })}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      onRetryPageData={retryPageData}
      refreshErrorOfPageData={refreshErrorOfPageData}
      simulation={simulation}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/",
)({
  component: RouteViewForSimulationDetails,
  loader: async ({ abortController, context, params, preload }) => {
    // Simulation metadata is required to render the page; summary and trial history are not.
    // Start those section queries without delaying the page shell.
    await Promise.all([
      startQueryWithDevelopmentState({
        abortController,
        idOfRoute:
          "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
        optionsOfQuery: queriesOfSimulation.summary(params.idOfSimulation),
        preload,
        queryClient: context.queryClient,
      }),
      startQueryWithDevelopmentState({
        abortController,
        idOfRoute:
          "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation",
        optionsOfQuery: queriesOfSimulation.trials(params.idOfSimulation),
        preload,
        queryClient: context.queryClient,
      }),
    ]);
    return null;
  },
  loaderDeps: () => ({}),
});

export { Route };
