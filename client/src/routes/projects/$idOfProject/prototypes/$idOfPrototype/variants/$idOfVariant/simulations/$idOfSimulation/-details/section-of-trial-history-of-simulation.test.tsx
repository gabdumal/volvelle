import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import type { DtoOfTrial } from "@/shared/api/generated/simulations/commands";
import type { StateOfQuery } from "@/shared/query/state-of-query";

import { SectionOfTrialHistoryOfSimulation } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-trial-history-of-simulation";

const DATE_OF_TRIAL = "2026-01-01T00:00:00.000Z";
const retryLoadingTrials = async (): Promise<void> => {
  await Promise.resolve();
};
const NUMBER_OF_FIRST_TRIAL = 1;
const STATUSES_OF_TRIAL = [
  "pending",
  "running",
  "completed",
  "truncated",
  "cancelled",
  "failed",
  "skipped",
  "futureState",
] as const;

const TRIALS_WITH_ALL_STATUSES = STATUSES_OF_TRIAL.map((status, index) => ({
  createdAt: DATE_OF_TRIAL,
  finishedAt: null,
  id: `trial-${status}`,
  idOfSimulation: "simulation",
  messageOfFailure: null,
  number: index + NUMBER_OF_FIRST_TRIAL,
  resultJson: null,
  startedAt: null,
  status,
  terminationReason: null,
})) satisfies DtoOfTrial[];

const STATE_OF_TRIALS: StateOfQuery<DtoOfTrial[]> = {
  data: TRIALS_WITH_ALL_STATUSES,
  error: null,
  isRefreshing: false,
  kind: "data",
};

const INDEX_OF_FIRST_POSITION = 0;
const INDEX_OF_SECOND_POSITION = 1;

describe("SectionOfTrialHistoryOfSimulation", () => {
  it("renders readable labels for every known trial status and preserves unknown statuses", () => {
    const markup = renderToStaticMarkup(
      <SectionOfTrialHistoryOfSimulation
        onRetry={retryLoadingTrials}
        stateOfTrials={STATE_OF_TRIALS}
      />,
    );

    for (const status of STATUSES_OF_TRIAL) {
      const expectedLabel =
        status === "futureState"
          ? status
          : status.charAt(INDEX_OF_FIRST_POSITION).toUpperCase() +
            status.slice(INDEX_OF_SECOND_POSITION);
      expect(markup).toContain(expectedLabel);
    }
  });
});
