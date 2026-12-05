import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { parseConfigurationOfSimulation } from "@/features/simulations/data-access/schemas-of-simulation";
import { BadgeForSimulationStatus } from "@/features/simulations/views/badge-for-simulation-status";
import { ActionsOfSimulationLifecycle } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/actions-of-simulation-lifecycle";
import { SectionOfSimulationConfiguration } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-configuration";
import { SectionOfSimulationPlayerAssignments } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-player-assignments";
import { SectionOfSimulationResults } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-results";
import { SectionOfTrialHistoryOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-trial-history-of-simulation";
import { SectionOfTrialProgressOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-trial-progress-of-simulation";
import { useSimulationDetails } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/use-simulation-details";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { Section } from "@/shared/components/layout/section";
import { ItemOfListOfDescriptions } from "@/shared/components/resources/list-of-descriptions";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfSimulationDetails {
  simulation: DtoOfSimulation;
}

const DESCRIPTIONS_OF_SIMULATION_STATUS: Partial<Record<string, string>> = {
  cancelled: "The simulation was cancelled.",
  cancelling: "Cancellation is in progress.",
  completed: "All requested trials have finished.",
  failed: "The simulation ended because of an error.",
  paused: "Processing is paused. Resume the simulation to continue.",
  pausing: "The simulation is finishing active work before pausing.",
  queued: "Waiting for an available execution slot.",
  running: "The simulation is currently processing trials.",
  stopped: "The simulation was stopped before all requested trials finished.",
  stopping: "The simulation is stopping after active work finishes.",
};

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
  const descriptionOfStatus = DESCRIPTIONS_OF_SIMULATION_STATUS[simulation.status] ?? "";

  return (
    <div className="flex flex-col gap-6">
      <Section title="Status">
        <div className="flex min-w-0 flex-col flex-wrap items-stretch justify-between gap-x-4 gap-y-3">
          <div
            aria-atomic="true"
            aria-live="polite"
            className="flex min-w-0 flex-1 grow flex-wrap items-center gap-x-3 gap-y-2"
          >
            <BadgeForSimulationStatus size="large" status={simulation.status} />
            {descriptionOfStatus.length > EMPTY ? (
              <p className="min-w-0 text-sm text-muted-foreground">{descriptionOfStatus}</p>
            ) : null}
          </div>
          <ActionsOfSimulationLifecycle
            isPending={isPendingMutation}
            onForceStop={handleForceStop}
            onPause={handlePause}
            onResume={handleResume}
            onStop={handleStop}
            simulation={simulation}
          />
        </div>
      </Section>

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
            throw new Error("Unsupported query state.", {
              cause: unhandledState,
            });
          }
        }
      })()}
      <SectionOfTrialHistoryOfSimulation onRetry={retryTrials} stateOfTrials={stateOfTrials} />
    </div>
  );
};

export { SectionOfSimulationDetails };
