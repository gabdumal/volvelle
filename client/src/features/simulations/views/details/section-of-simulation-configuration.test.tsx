import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { parseConfigurationOfSimulation } from "@/features/simulations/data-access/schemas-of-simulation";
import { SectionOfSimulationConfiguration } from "@/features/simulations/views/details/section-of-simulation-configuration";

const parsedConfiguration = parseConfigurationOfSimulation(
  JSON.stringify({
    assignments: [
      {
        configuration: {
          leniency: 0.25,
          maxIterationsPerMove: 42,
          maxSearchDepthPerMove: 7,
          maxSecondsPerMove: 1.5,
        },
        numberOfPlayer: 1,
        registeredAgentName: "Alpha-Beta",
      },
      {
        configuration: {
          leniency: null,
          maxIterationsPerMove: null,
          maxSearchDepthPerMove: null,
          maxSecondsPerMove: null,
        },
        numberOfPlayer: 2,
        registeredAgentName: "Random",
      },
    ],
    countOfTrialsRequested: 10,
    maxTurnsPerPlayer: null,
    versionOfJava: "25",
    versionOfLudii: "1.3.14",
  }),
);

if (parsedConfiguration === null) {
  throw new Error("The simulation configuration fixture must be valid.");
}

const configuration = parsedConfiguration;

const simulation: DtoOfSimulation = {
  configurationJson: "{}",
  countOfTrialsRequested: 10,
  createdAt: "2026-01-01T00:00:00.000Z",
  fingerprintOfConfiguration: "fingerprint",
  finishedAt: null,
  id: "simulation",
  idOfVariant: "variant",
  messageOfFailure: null,
  name: "Test simulation",
  notes: "",
  startedAt: null,
  status: "completed",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const assignmentUsingDefaults = configuration.assignments.find(
  (assignment) => assignment.registeredAgentName === "Random",
);
const COUNT_OF_DEFAULT_LIMITS_IN_FIXTURE = Object.values(
  assignmentUsingDefaults?.configuration ?? {},
).filter((value) => value === null).length;

describe("SectionOfSimulationConfiguration", () => {
  it("displays every saved player limit and identifies defaults", () => {
    const markup = renderToStaticMarkup(
      <SectionOfSimulationConfiguration configuration={configuration} simulation={simulation} />,
    );

    expect(markup).toContain("Maximum seconds per move");
    expect(markup).toMatch(/1[,.]5 s/u);
    expect(markup).toContain("Maximum iterations per move");
    expect(markup).toContain("42");
    expect(markup).toContain("Maximum search depth per move");
    expect(markup).toContain(">7</span>");
    expect(markup).toContain("Leniency");
    expect(markup).toMatch(/0[,.]25/u);
    expect(markup.match(/>Default</gu)).toHaveLength(COUNT_OF_DEFAULT_LIMITS_IN_FIXTURE);
  });
});
