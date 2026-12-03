import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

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
import { Section } from "@/shared/components/layout/section";
import { ItemOfListOfDescriptions } from "@/shared/components/resources/list-of-descriptions";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";
import { Separator } from "@/shared/components/ui/separator";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfSimulationDetails {
  simulation: DtoOfSimulation;
}

const SectionOfSimulationDetails = ({ simulation }: PropsOfSectionOfSimulationDetails) => {
  const isPolling = shouldPollSimulation(simulation);
  const summaryQuery = useQuery({
    ...queriesOfSimulation.summary(simulation.id, isPolling),
  });
  const trialsQuery = useQuery({
    ...queriesOfSimulation.trials(simulation.id, isPolling),
  });
  const pauseMutation = useLifecycleMutationOfSimulation("pause", simulation.id);
  const resumeMutation = useLifecycleMutationOfSimulation("resume", simulation.id);
  const stopMutation = useLifecycleMutationOfSimulation("stop", simulation.id);
  const forceStopMutation = useLifecycleMutationOfSimulation("cancel", simulation.id);
  const wasPollingRef = useRef(isPolling);
  const isPendingMutation =
    pauseMutation.isPending ||
    resumeMutation.isPending ||
    stopMutation.isPending ||
    forceStopMutation.isPending;
  const mutationError =
    pauseMutation.error ?? resumeMutation.error ?? stopMutation.error ?? forceStopMutation.error;

  useEffect(() => {
    // Summary and trial polling can stop on different ticks.
    // Refresh both after the simulation leaves an active state.
    if (wasPollingRef.current && !isPolling) {
      Promise.all([summaryQuery.refetch(), trialsQuery.refetch()]).catch(() => {
        // The queries retain their own error states if the final refresh fails.
      });
    }

    wasPollingRef.current = isPolling;
  }, [isPolling, summaryQuery, trialsQuery]);

  const summary = summaryQuery.data;
  const trials = trialsQuery.data ?? [];
  const configuration = parseConfigurationOfSimulation(simulation.configurationJson);

  return (
    <div className="flex flex-col gap-6">
      <Section title="Status">
        <ActionsOfSimulationLifecycle
          isPending={isPendingMutation}
          onForceStop={() => {
            forceStopMutation.mutate();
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
      </Section>

      <SectionOfResourceDetails notes={simulation.notes}>
        <ItemOfListOfDescriptions term="Created">
          {new Date(simulation.createdAt).toLocaleString()}
        </ItemOfListOfDescriptions>
      </SectionOfResourceDetails>

      {mutationError === null ? null : (
        <AlertForError
          error={mutationError}
          fallbackDescription="The requested simulation action could not be completed."
          title="Action failed"
        />
      )}

      {typeof simulation.messageOfFailure === "string" &&
      simulation.messageOfFailure.length > EMPTY ? (
        <AlertForError
          error={simulation.messageOfFailure}
          fallbackDescription="The simulation terminated with an error."
          title="Simulation failure"
        />
      ) : null}

      <Separator />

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
  );
};

export { SectionOfSimulationDetails };
