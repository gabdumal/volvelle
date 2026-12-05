import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { parseConfigurationOfSimulation } from "@/features/simulations/data-access/schemas-of-simulation";
import { SectionOfSimulationConfiguration } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-configuration";

const configuration = parseConfigurationOfSimulation(
  JSON.stringify({
    assignments: [],
    countOfTrialsRequested: 10,
    maxTurnsPerPlayer: null,
    variant: {
      metadataOfGame: { name: "Chess" },
      optionsInEffect: ["Option A", "Option B"],
    },
    versionOfJava: "25",
    versionOfLudii: "1.3.14",
  }),
);

if (configuration === null) {
  throw new Error("The simulation configuration fixture must be valid.");
}

describe("SectionOfSimulationConfiguration", () => {
  it("renders general configuration as a description list", () => {
    const markup = renderToStaticMarkup(
      <SectionOfSimulationConfiguration
        configuration={configuration}
        countOfTrialsRequested={10}
      />,
    );

    expect(markup).toContain("<dl");
    expect(markup).toContain("<dt");
    expect(markup).toContain("<dd");
    expect(markup).toContain("Chess");
    expect(markup).toContain(">10</span>");
    expect(markup).toContain("No limit");
    expect(markup).toContain("Option A");
    expect(markup).toContain("Option B");
    expect(markup).toContain("1.3.14");
    expect(markup).toContain("25");
    expect(markup).not.toContain("Player assignments");
  });
});
