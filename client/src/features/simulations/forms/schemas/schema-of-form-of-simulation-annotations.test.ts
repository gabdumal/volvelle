import { describe, expect, it } from "vite-plus/test";

import { SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS } from "@/features/simulations/forms/schemas/schema-of-form-of-simulation-annotations";
import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import { AT_LEAST_ONE } from "@/shared/lib/utils";

const VALID_NAME = "Baseline matchup";
const EMPTY_NOTES = "";

const valuesOfForm = (name: string, notes = EMPTY_NOTES) => ({ name, notes });

describe("Simulation annotation form schema", () => {
  it("requires a non-empty simulation name", () => {
    expect(
      SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS.safeParse(valuesOfForm(VALID_NAME)).success,
    ).toBe(true);
    expect(SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS.safeParse(valuesOfForm(" ")).success).toBe(
      false,
    );
  });

  it("enforces the generated name grapheme limit", () => {
    const overLimitName = "x".repeat(RULES_OF_SIMULATION.name.maxGraphemes + AT_LEAST_ONE);

    expect(
      SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS.safeParse(valuesOfForm(overLimitName)).success,
    ).toBe(false);
  });

  it("enforces the generated notes grapheme limit", () => {
    const overLimitNotes = "x".repeat(RULES_OF_SIMULATION.notes.maxGraphemes + AT_LEAST_ONE);

    expect(
      SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS.safeParse(valuesOfForm(VALID_NAME, overLimitNotes))
        .success,
    ).toBe(false);
  });
});
