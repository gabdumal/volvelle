import { describe, expect, it } from "vite-plus/test";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import {
  countActivationStates,
  createActivationUpdates,
  hasOptionInEffect,
  hasOriginOfType,
  hasStatusOfVariant,
  labelOfOriginOfVariant,
  labelOfVariant,
  searchableTextOfVariant,
} from "@/features/variants/utilities-of-variant";

const variant = (overrides: Partial<DtoOfVariant> = {}): DtoOfVariant => ({
  fingerprint: "sha256:test",
  id: "00000000-0000-4000-8000-000000000001",
  idOfPrototype: "00000000-0000-4000-8000-000000000002",
  isActive: false,
  metadataOfGame: { countOfBoardSites: 81, countOfPlayers: 2, name: "Test Game" },
  name: null,
  notes: "",
  optionsInEffect: ["Board Size/9x9", "Players/2"],
  origins: [{ indexOfCombination: 0, kind: "cartesianCombination" }],
  primaryOrigin: { indexOfCombination: 0, kind: "cartesianCombination" },
  ...overrides,
});

describe("Variant management helpers", () => {
  it("creates searchable text from names, options in effect, and origins", () => {
    const namedVariant = variant({ name: "Classic" });
    const variantWithOption = variant({ optionsInEffect: ["Players/4"] });

    expect(searchableTextOfVariant(namedVariant)).toContain("classic");
    expect(searchableTextOfVariant(variantWithOption)).toContain("players/4");
    expect(searchableTextOfVariant(variantWithOption)).toContain("option combination");
  });

  it("supports the individual table filter predicates", () => {
    const includedVariant = variant({ isActive: true });
    const hiddenVariant = variant({ isActive: false });

    expect(hasOptionInEffect(includedVariant, "all")).toBe(true);
    expect(hasOptionInEffect(includedVariant, "Players/2")).toBe(true);
    expect(hasOptionInEffect(includedVariant, "Players/4")).toBe(false);
    expect(hasOriginOfType(includedVariant, "cartesian")).toBe(true);
    expect(hasOriginOfType(includedVariant, "ruleset")).toBe(false);
    expect(hasStatusOfVariant(includedVariant, "included")).toBe(true);
    expect(hasStatusOfVariant(hiddenVariant, "hidden")).toBe(true);
  });

  it("creates only changed activation updates", () => {
    const variants = [
      variant({ id: "keep", isActive: true }),
      variant({ id: "hide", isActive: true }),
    ];
    expect(createActivationUpdates(variants, { hide: false, keep: true })).toEqual([
      { idOfVariant: "hide", isActive: false },
    ]);
  });

  it("counts included and hidden items from the staged state", () => {
    const variants = [
      variant({ id: "first-variant", isActive: true }),
      variant({ id: "second-variant" }),
    ];
    expect(
      countActivationStates(variants, { "first-variant": false, "second-variant": true }),
    ).toEqual({
      hiddenCount: 1,
      includedCount: 1,
    });
  });

  it("uses options in effect as the primary label for unnamed variants", () => {
    expect(labelOfVariant(variant())).toBe("Board Size/9x9 · Players/2");
    expect(labelOfVariant(variant({ optionsInEffect: ["End Rules: Capture all the dogs"] }))).toBe(
      "End Rules: Capture all the dogs",
    );
    expect(
      labelOfVariant(variant({ optionsInEffect: ["End Rules: Capture at least five dogs"] })),
    ).toBe("End Rules: Capture at least five dogs");
    expect(labelOfVariant(variant({ optionsInEffect: [] }))).toBe("Default configuration");
    expect(labelOfVariant(variant({ name: "Classic" }))).toBe("Classic");
  });

  it("labels all three origin kinds", () => {
    expect(labelOfOriginOfVariant({ kind: "defaultGame" })).toBe("Default game");
    expect(
      labelOfOriginOfVariant({
        heading: "Classic",
        indexOfConfiguration: 0,
        indexOfDeclaration: 0,
        kind: "ruleset",
      }),
    ).toBe("Ruleset · Classic");
    expect(labelOfOriginOfVariant({ indexOfCombination: 1, kind: "cartesianCombination" })).toBe(
      "Option combination",
    );
  });
});
