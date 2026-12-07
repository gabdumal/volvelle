import { describe, expect, it } from "vite-plus/test";

import type { VariantInPrototypeList } from "@/shared/api/generated/variants/commands";

import {
  countActivationStates,
  createActivationUpdates,
  hasOptionSelection,
  hasOriginOfType,
  hasStatusOfVariant,
  labelOfOriginOfVariant,
  labelOfVariant,
  searchableTextOfVariant,
} from "@/features/variants/model/utilities-of-variant";

const originDefault = {
  displayName: "Default Game",
  idOfOriginDefinition: "origin-default",
  kind: "defaultGame",
} as const;

const originRuleset = {
  displayName: "Classic Rules",
  idOfOriginDefinition: "origin-classic",
  kind: "ruleset",
} as const;

const variant = (overrides: Partial<VariantInPrototypeList> = {}): VariantInPrototypeList => ({
  fingerprint: "sha256:test",
  id: "00000000-0000-4000-8000-000000000001",
  idOfPrototype: "00000000-0000-4000-8000-000000000002",
  isActive: false,
  metadataOfGame: { countOfBoardSites: 81, countOfPlayers: 2, name: "Test game" },
  name: null,
  notes: "",
  optionSelections: [
    { idOfOptionCategory: "category-board-size", idOfOptionItem: "item-9x9" },
    { idOfOptionCategory: "category-players", idOfOptionItem: "item-players-2" },
  ],
  optionsInEffect: ["Board Size/9x9", "Players/2"],
  origins: [originRuleset],
  ...overrides,
});

describe("Variant management helpers", () => {
  it("creates searchable text from names, options in effect, and Origin names", () => {
    const namedVariant = variant({ name: "Classic" });
    const variantWithOption = variant({ optionsInEffect: ["Players/4"] });

    expect(searchableTextOfVariant(namedVariant)).toContain("classic");
    expect(searchableTextOfVariant(variantWithOption)).toContain("players/4");
    expect(searchableTextOfVariant(variantWithOption)).toContain("classic rules");
  });

  it("supports filters for Default Game, Rulesets, and unmatched Variants", () => {
    const includedVariant = variant({ isActive: true, origins: [originDefault, originRuleset] });
    const hiddenVariant = variant({ isActive: false, origins: [] });

    expect(hasOptionSelection(includedVariant, "all")).toBe(true);
    expect(hasOptionSelection(includedVariant, "item-players-2")).toBe(true);
    expect(hasOptionSelection(includedVariant, "item-players-4")).toBe(false);
    expect(hasOriginOfType(includedVariant, "default")).toBe(true);
    expect(hasOriginOfType(includedVariant, "ruleset")).toBe(true);
    expect(hasOriginOfType(hiddenVariant, "unmatched")).toBe(true);
    expect(hasOriginOfType(includedVariant, "unmatched")).toBe(false);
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
      countOfHiddenVariants: 1,
      countOfIncludedVariants: 1,
    });
  });

  it("uses a neutral placeholder for unnamed variants instead of compiled options", () => {
    expect(labelOfVariant(variant())).toBe("Unnamed variant");
    expect(
      labelOfVariant(variant({ optionsInEffect: ["End Rules: Capture at least five dogs"] })),
    ).toBe("Unnamed variant");
    expect(labelOfVariant(variant({ name: "Classic" }))).toBe("Classic");
  });

  it("uses each Origin Definition's display name as its label", () => {
    expect(labelOfOriginOfVariant(originDefault)).toBe("Default Game");
    expect(labelOfOriginOfVariant(originRuleset)).toBe("Classic Rules");
  });
});
