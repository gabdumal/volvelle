import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { parseConfigurationOfSimulation } from "@/features/simulations/api/schemas-of-simulation";
import { ActionsOfSimulationLifecycle } from "@/features/simulations/components/details/actions-of-simulation-lifecycle";
import { SectionOfSimulationConfiguration } from "@/features/simulations/components/details/section-of-simulation-configuration";
import { SectionOfSimulationResults } from "@/features/simulations/components/details/section-of-simulation-results";
import { SectionOfTrialHistoryOfSimulation } from "@/features/simulations/components/details/section-of-trial-history-of-simulation";
import { SectionOfTrialProgressOfSimulation } from "@/features/simulations/components/details/section-of-trial-progress-of-simulation";
import { useSimulationDetails } from "@/features/simulations/hooks/use-simulation-details";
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
  const {
    errorOfMutation: mutationError,
    errorOfSummary,
    errorOfTrials,
    handleForceStop,
    handlePause,
    handleResume,
    handleStop,
    isPendingMutation,
    isSummaryPending,
    isTrialsPending,
    summary,
    trials,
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
        error={errorOfSummary}
        isPending={isSummaryPending}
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
        error={errorOfTrials}
        isPending={isTrialsPending}
        trials={trials}
      />
    </div>
  );
};

export { SectionOfSimulationDetails };
