import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { DEFINITION_OF_SIMULATION } from "@/features/simulations/data-access/definition-of-simulation";
import { useDeleteMutationOfSimulation } from "@/features/simulations/data-access/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { parseConfigurationOfSimulation } from "@/features/simulations/data-access/schemas-of-simulation";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { NotFoundVariantState } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/not-found-variant-state";
import { useVariantRouteContext } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/-shared/use-variant-route-context";
import { Route as RouteOfVariant } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/route";
import { SectionOfSimulationConfiguration } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-configuration";
import { SectionOfSimulationPlayerAssignments } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-player-assignments";
import { SectionOfSimulationResults } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-results";
import { SectionOfSimulationStatus } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-status";
import { SectionOfTrialHistoryOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-trial-history-of-simulation";
import { SectionOfTrialProgressOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-trial-progress-of-simulation";
import { useSimulationDetails } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/use-simulation-details";
import { Route as RouteOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/route";
import { createAncestorsOfVariant } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { Page } from "@/shared/components/layout/page";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { ItemOfListOfDescriptions } from "@/shared/components/resources/list-of-descriptions";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";
import { EMPTY } from "@/shared/lib/utils";
import { throwIfQueryHasError } from "@/shared/query/throw-if-query-has-error";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

interface PropsOfPageForSimulationDetails {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  simulation: DtoOfSimulation;
}

const DESCRIPTION_OF_SIMULATION_DELETION =
  "Deleting this simulation cancels any active execution and permanently removes its trial history. This action cannot be undone.";

const PageForSimulationDetails = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  simulation,
}: PropsOfPageForSimulationDetails) => {
  const {
    errorOfMutation: mutationError,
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
      <SectionOfSimulationStatus
        isPending={isPendingMutation}
        onForceStop={handleForceStop}
        onPause={handlePause}
        onResume={handleResume}
        onStop={handleStop}
        simulation={simulation}
      />

      <SectionOfResourceDetails notes={simulation.notes}>
        <ItemOfListOfDescriptions term="Created">
          <time dateTime={simulation.createdAt}>
            {new Date(simulation.createdAt).toLocaleString()}
          </time>
        </ItemOfListOfDescriptions>
      </SectionOfResourceDetails>

      {mutationError === null ? null : (
        <ErrorAlert
          description="The requested simulation action could not be completed."
          error={mutationError}
          title="Action failed"
        />
      )}

      {typeof simulation.messageOfFailure === "string" &&
      simulation.messageOfFailure.length > EMPTY ? (
        <ErrorAlert
          description="The simulation terminated with an error."
          error={simulation.messageOfFailure}
          title="Simulation failure"
        />
      ) : null}

      <SectionOfTrialProgressOfSimulation
        countOfTrialsRequested={simulation.countOfTrialsRequested}
        onRetry={retrySummary}
        stateOfSummary={stateOfSummary}
      />

      <SectionOfSimulationConfiguration
        configuration={configuration}
        countOfTrialsRequested={simulation.countOfTrialsRequested}
      />

      <SectionOfSimulationPlayerAssignments configuration={configuration} />
      {(() => {
        switch (stateOfSummary.kind) {
          case "loading":
          case "error":
          case "idle":
            return null;

          case "data":
            return <SectionOfSimulationResults summary={stateOfSummary.data} />;

          default: {
            const unhandledState: never = stateOfSummary;
            throw new Error("Unsupported query state.", { cause: unhandledState });
          }
        }
      })()}

      <SectionOfTrialHistoryOfSimulation onRetry={retryTrials} stateOfTrials={stateOfTrials} />
    </Page>
  );
};

const ComponentForRouteToDetailSimulation = () => {
  const { idOfProject, idOfPrototype, idOfVariant } = RouteOfVariant.useParams();
  const { idOfSimulation } = RouteOfSimulation.useParams();
  const queryOfSimulation = useSuspenseQuery(queriesOfSimulation.detail(idOfSimulation));
  const { project, prototype, variant } = useVariantRouteContext({
    idOfProject,
    idOfPrototype,
    idOfVariant,
  });
  throwIfQueryHasError(queryOfSimulation);
  const { data: simulation } = queryOfSimulation;

  if (typeof variant === "undefined") {
    return (
      <PageWithCenteredContent>
        <NotFoundVariantState idOfProject={idOfProject} idOfPrototype={idOfPrototype} />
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
      simulation={simulation}
    />
  );
};

const Route = createFileRoute(
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/",
)({
  component: ComponentForRouteToDetailSimulation,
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
