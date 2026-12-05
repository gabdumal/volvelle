import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { parseConfigurationOfSimulation } from "@/features/simulations/data-access/schemas-of-simulation";
import { SectionOfSimulationPlayerAssignments } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-player-assignments";

const COUNT_OF_DEFAULT_VALUES = 4;
const MAX_SECONDS_PER_MOVE = 1.5;
const LENIENCY = 0.25;

const configuration = parseConfigurationOfSimulation(
  JSON.stringify({
    assignments: [
      {
        configuration: {
          leniency: LENIENCY,
          maxIterationsPerMove: 42,
          maxSearchDepthPerMove: 7,
          maxSecondsPerMove: MAX_SECONDS_PER_MOVE,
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

if (configuration === null) {
  throw new Error("The simulation configuration fixture must be valid.");
}

describe("SectionOfSimulationPlayerAssignments", () => {
  it("renders one table row per player and preserves default values", () => {
    const markup = renderToStaticMarkup(
      <SectionOfSimulationPlayerAssignments configuration={configuration} />,
    );

    expect(markup).toContain("<table");
    expect(markup).toContain("Player 1");
    expect(markup).toContain("Player 2");
    expect(markup).toContain("Alpha-Beta");
    expect(markup).toContain("Random");
    expect(markup).toContain(`${MAX_SECONDS_PER_MOVE.toLocaleString()} s`);
    expect(markup).toContain("42");
    expect(markup).toContain("7");
    expect(markup).toContain(LENIENCY.toLocaleString());
    expect(markup.match(/>Default<\/td>/gu)).toHaveLength(COUNT_OF_DEFAULT_VALUES);
  });
});
