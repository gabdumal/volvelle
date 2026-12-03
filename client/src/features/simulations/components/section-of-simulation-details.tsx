import { IconAlertCircle } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { useLifecycleMutationOfSimulation } from "@/features/simulations/api/mutations-of-simulation";
import {
  queriesOfSimulation,
  shouldPollSimulation,
} from "@/features/simulations/api/queries-of-simulation";
import { parseConfigurationOfSimulation } from "@/features/simulations/api/schemas-of-simulation";
import { ActionsOfSimulationLifecycle } from "@/features/simulations/components/details/actions-of-simulation-lifecycle";
import { SectionOfSimulationConfiguration } from "@/features/simulations/components/details/section-of-simulation-configuration";
import { SectionOfSimulationResults } from "@/features/simulations/components/details/section-of-simulation-results";
import { SectionOfTrialHistoryOfSimulation } from "@/features/simulations/components/details/section-of-trial-history-of-simulation";
import { SectionOfTrialProgressOfSimulation } from "@/features/simulations/components/details/section-of-trial-progress-of-simulation";
import { AlertForError } from "@/shared/components/feedback/alert-for-error";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { EmptyStateForEntityLoadingError } from "@/shared/components/feedback/loading/empty-state-for-entity-loading-error";
import { Section } from "@/shared/components/layout/section";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";
import { Separator } from "@/shared/components/ui/separator";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfSimulationDetails {
  idOfSimulation: string;
  idOfVariant: string;
}

const SectionOfSimulationDetails = ({
  idOfSimulation,
  idOfVariant,
}: PropsOfSectionOfSimulationDetails) => {
  const simulationQuery = useQuery(queriesOfSimulation.detail(idOfSimulation));
  const simulation = simulationQuery.data;
  const isPolling = shouldPollSimulation(simulation ?? null);
  const canLoadSimulationData =
    typeof simulation !== "undefined" && simulation.idOfVariant === idOfVariant;
  const summaryQuery = useQuery({
    ...queriesOfSimulation.summary(idOfSimulation, isPolling),
    enabled: canLoadSimulationData,
  });
  const trialsQuery = useQuery({
    ...queriesOfSimulation.trials(idOfSimulation, isPolling),
    enabled: canLoadSimulationData,
  });
  const pauseMutation = useLifecycleMutationOfSimulation("pause", idOfSimulation);
  const resumeMutation = useLifecycleMutationOfSimulation("resume", idOfSimulation);
  const stopMutation = useLifecycleMutationOfSimulation("stop", idOfSimulation);
  const cancelMutation = useLifecycleMutationOfSimulation("cancel", idOfSimulation);
  const wasPollingRef = useRef(isPolling);
  const isPendingMutation =
    pauseMutation.isPending ||
    resumeMutation.isPending ||
    stopMutation.isPending ||
    cancelMutation.isPending;
  const mutationError =
    pauseMutation.error ?? resumeMutation.error ?? stopMutation.error ?? cancelMutation.error;

  useEffect(() => {
    // Summary and trial polling can stop on different ticks.
    // Refresh both after the simulation leaves an active state.
    if (wasPollingRef.current && !isPolling) {
      Promise.all([summaryQuery.refetch(), trialsQuery.refetch()]).catch(() => {
        // The queries retain their own error states if the final refresh fails.
      });
    }

    wasPollingRef.current = isPolling;
  }, [isPolling, summaryQuery.refetch, trialsQuery.refetch]);

  if (simulationQuery.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-24 w-full" />
        <div className="grid gap-6 md:grid-cols-2">
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (simulationQuery.isError) {
    return (
      <EmptyStateForEntityLoadingError
        nameOfEntity="simulation"
        onRetry={async () => {
          await simulationQuery.refetch();
        }}
      />
    );
  }

  if (typeof simulation === "undefined") {
    return (
      <EmptyState
        description="The requested simulation does not exist or may have been deleted."
        icon={<IconAlertCircle />}
        title="Simulation not found"
        variant="danger"
      />
    );
  }

  if (simulation.idOfVariant !== idOfVariant) {
    return (
      <EmptyState
        description="This simulation does not belong to the requested variant."
        icon={<IconAlertCircle />}
        title="Simulation unavailable"
        variant="danger"
      />
    );
  }

  const summary = summaryQuery.data;
  const trials = trialsQuery.data ?? [];
  const configuration = parseConfigurationOfSimulation(simulation.configurationJson);

  return (
    <>
      <SectionOfResourceDetails notes={simulation.notes} />
      <Section
        actions={
          <ActionsOfSimulationLifecycle
            isPending={isPendingMutation}
            onCancel={() => {
              cancelMutation.mutate();
            }}
            onPause={() => {
              pauseMutation.mutate();
            }}
            onResume={() => {
              resumeMutation.mutate();
            }}
            onStop={() => {
              stopMutation.mutate();
            }}
            simulation={simulation}
          />
        }
        className="gap-6"
        subtitle={`Created ${new Date(simulation.createdAt).toLocaleString()} · ID ${simulation.id}`}
        title={simulation.name}
      >
        <div className="flex flex-col gap-6">
          {mutationError === null ? null : (
            <AlertForError
              error={mutationError}
              fallbackDescription="The requested simulation action could not be completed."
              title="Action failed"
            />
          )}

          {simulation.messageOfFailure !== null && simulation.messageOfFailure.length > EMPTY ? (
            <AlertForError
              error={simulation.messageOfFailure}
              fallbackDescription="The simulation terminated with an error."
              title="Simulation failure"
            />
          ) : null}

          <SectionOfTrialProgressOfSimulation
            countOfTrialsRequested={simulation.countOfTrialsRequested}
            error={summaryQuery.isError ? summaryQuery.error : null}
            isPending={summaryQuery.isPending}
            summary={summary}
          />
          <Separator />
          <SectionOfSimulationConfiguration configuration={configuration} simulation={simulation} />
          {typeof summary === "undefined" ? null : (
            <>
              <Separator />
              <SectionOfSimulationResults summary={summary} />
            </>
          )}
          <Separator />
          <SectionOfTrialHistoryOfSimulation
            error={trialsQuery.isError ? trialsQuery.error : null}
            isPending={trialsQuery.isPending}
            trials={trials}
          />
        </div>
      </Section>
    </>
  );
};

export { SectionOfSimulationDetails };
