import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { parseConfigurationOfSimulation } from "@/features/simulations/data-access/schemas-of-simulation";
import { useSimulationDetails } from "@/features/simulations/hooks/use-simulation-details";
import { ActionsOfSimulationLifecycle } from "@/features/simulations/views/details/actions-of-simulation-lifecycle";
import { SectionOfSimulationConfiguration } from "@/features/simulations/views/details/section-of-simulation-configuration";
import { SectionOfSimulationResults } from "@/features/simulations/views/details/section-of-simulation-results";
import { SectionOfTrialHistoryOfSimulation } from "@/features/simulations/views/details/section-of-trial-history-of-simulation";
import { SectionOfTrialProgressOfSimulation } from "@/features/simulations/views/details/section-of-trial-progress-of-simulation";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { Section } from "@/shared/components/layout/section";
import { ItemOfListOfDescriptions } from "@/shared/components/resources/list-of-descriptions";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";
import { Separator } from "@/shared/components/ui/separator";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfSimulationDetails {
  simulation: DtoOfSimulation;
}

const SectionOfSimulationDetails = ({ simulation }: PropsOfSectionOfSimulationDetails) => {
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

  return (
    <div className="flex flex-col gap-6">
      <Section title="Status">
        <ActionsOfSimulationLifecycle
          isPending={isPendingMutation}
          onForceStop={handleForceStop}
          onPause={handlePause}
          onResume={handleResume}
          onStop={handleStop}
          simulation={simulation}
        />
      </Section>

      <SectionOfResourceDetails notes={simulation.notes}>
        <ItemOfListOfDescriptions term="Created">
          {new Date(simulation.createdAt).toLocaleString()}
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

      <Separator />

      <SectionOfTrialProgressOfSimulation
        countOfTrialsRequested={simulation.countOfTrialsRequested}
        onRetry={retrySummary}
        stateOfSummary={stateOfSummary}
      />
      <Separator />
      <SectionOfSimulationConfiguration configuration={configuration} simulation={simulation} />
      {stateOfSummary.kind === "data" ? (
        <>
          <Separator />
          <SectionOfSimulationResults summary={stateOfSummary.data} />
        </>
      ) : null}
      <Separator />
      <SectionOfTrialHistoryOfSimulation onRetry={retryTrials} stateOfTrials={stateOfTrials} />
    </div>
  );
};

export { SectionOfSimulationDetails };
