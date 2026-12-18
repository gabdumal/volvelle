import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import type { TrialInSimulationList } from "@/shared/api/generated/simulations/commands";

import { SectionOfSimulationTrialHistory } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-trial-history";

const NUMBER_OF_FIRST_TRIAL = 1;
const NUMBER_OF_SECOND_TRIAL = 2;

const createTrial = (number: number): TrialInSimulationList => ({
  countOfMoves: null,
  createdAt: "2026-12-18T00:00:00Z",
  durationInMilliseconds: null,
  finishedAt: null,
  id: `trial-${number}`,
  idOfSimulation: "simulation-trial-history",
  messageOfFailure: null,
  number,
  numberOfWinningPlayer: null,
  startedAt: null,
  status: number === NUMBER_OF_FIRST_TRIAL ? "running" : "pending",
  terminationReason: null,
});

describe("SectionOfSimulationTrialHistory", () => {
  it("shows the earliest Trial first and explains the loaded-page filter scope", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SectionOfSimulationTrialHistory
          errorOfLoadingMore={null}
          hasMoreTrials
          isLoadingMore={false}
          onLoadMore={async () => {
            await Promise.resolve();
          }}
          onRetry={async () => {
            await Promise.resolve();
          }}
          stateOfTrials={{
            data: [createTrial(NUMBER_OF_SECOND_TRIAL), createTrial(NUMBER_OF_FIRST_TRIAL)],
            kind: "data",
          }}
        />
      </QueryClientProvider>,
    );

    const table = screen.getByRole("table", { name: "Trial history" });
    const rows = within(table).getAllByRole("row");

    expect(rows[1]).toHaveTextContent("1");
    expect(
      screen.getByText(
        "Search and status filters apply to loaded trials only. Load more trials to include additional records.",
      ),
    ).toBeInTheDocument();
  });
});
