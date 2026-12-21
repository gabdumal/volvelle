import type { UseQueryResult } from "@tanstack/react-query";

import { IconHistoryOff } from "@tabler/icons-react";

import type { SummaryOfSimulationForDisplay } from "@/features/simulations/data-access/api-of-simulation";
import type { TrialInSimulationList_Serialize } from "@/shared/api/generated/simulations/commands";

import {
  type StatusOfSimulation,
  isActiveStatusOfSimulation,
} from "@/features/simulations/model/status-of-simulation";
import { SectionOfSimulationResults } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-results";
import { SectionOfSimulationTrialHistory } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-trial-history";
import { Feedback } from "@/shared/components/feedback/feedback";

const PRESENTATION_OF_SIMULATION_OUTCOMES_BY_ACTIVE_STATUS = {
  pausing: {
    description:
      "The simulation is finishing its active trials before pausing. Results and trial history will appear when the simulation is no longer active.",
    title: "Simulation is pausing",
  },
  queued: {
    description:
      "This simulation is waiting for an execution slot. Results and trial history will appear when the simulation is no longer active.",
    title: "Simulation is queued",
  },
  running: {
    description:
      "Results and individual trial records are not refreshed while execution is active. Pause the simulation to inspect the available outcomes, or wait for it to finish.",
    title: "Simulation is running",
  },
} satisfies Record<"pausing" | "queued" | "running", { description: string; title: string }>;

interface PropsOfSectionOfSimulationOutcomes {
  idOfSimulation: string;
  onRetryResults: () => Promise<void>;
  onRetryTrials: () => Promise<void>;
  queryOfResults: UseQueryResult<SummaryOfSimulationForDisplay>;
  queryOfTrials: UseQueryResult<TrialInSimulationList_Serialize[]>;
  status: StatusOfSimulation;
}

const SectionOfSimulationOutcomes = ({
  idOfSimulation,
  onRetryResults,
  onRetryTrials,
  queryOfResults,
  queryOfTrials,
  status,
}: PropsOfSectionOfSimulationOutcomes) => {
  if (isActiveStatusOfSimulation(status)) {
    const presentation = PRESENTATION_OF_SIMULATION_OUTCOMES_BY_ACTIVE_STATUS[status];
    return (
      <Feedback
        assertive={false}
        border="dashed"
        description={presentation.description}
        headingLevel="h2"
        icon={<IconHistoryOff />}
        title={presentation.title}
        tone="muted"
      />
    );
  }

  return (
    <>
      <SectionOfSimulationResults onRetry={onRetryResults} query={queryOfResults} />

      <SectionOfSimulationTrialHistory
        idOfSimulation={idOfSimulation}
        onRetry={onRetryTrials}
        query={queryOfTrials}
      />
    </>
  );
};

export { SectionOfSimulationOutcomes };
