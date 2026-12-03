import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { parseConfigurationOfSimulation } from "@/features/simulations/api/schemas-of-simulation";
import { SectionOfSimulationConfiguration } from "@/features/simulations/components/details/section-of-simulation-configuration";

const configuration = parseConfigurationOfSimulation(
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

const simulation = { countOfTrialsRequested: 10 } as DtoOfSimulation;

describe("SectionOfSimulationConfiguration", () => {
  it("displays all four saved player limits and identifies defaults", () => {
    const markup = renderToStaticMarkup(
      <SectionOfSimulationConfiguration configuration={configuration} simulation={simulation} />,
    );

    expect(markup).toContain("Maximum seconds per move");
    expect(markup).toContain("1.5 s");
    expect(markup).toContain("Maximum iterations per move");
    expect(markup).toContain("42");
    expect(markup).toContain("Maximum search depth per move");
    expect(markup).toContain(">7</span>");
    expect(markup).toContain("Leniency");
    expect(markup).toContain("0.25");
    expect(markup.match(/>Default</g)).toHaveLength(4);
  });
});
