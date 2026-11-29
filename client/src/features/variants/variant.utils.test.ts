import { describe, expect, it } from "vite-plus/test";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import {
  countActivationStates,
  createActivationUpdates,
  hasEffectiveOption,
  hasOriginOfType,
  hasVariantStatus,
  labelOfVariant,
  labelOfVariantOrigin,
  searchableTextOfVariant,
} from "@/features/variants/variant.utils";

const variant = (overrides: Partial<DtoOfVariant> = {}): DtoOfVariant => ({
  effectiveOptions: ["Board Size/9x9", "Players/2"],
  fingerprint: "sha256:test",
  gameMetadata: { boardSiteCount: 81, name: "Test Game", playerCount: 2 },
  id: "00000000-0000-4000-8000-000000000001",
  idOfPrototype: "00000000-0000-4000-8000-000000000002",
  isActive: false,
  name: null,
  notes: "",
  origins: [{ combinationIndex: 0, kind: "cartesianCombination" }],
  primaryOrigin: { combinationIndex: 0, kind: "cartesianCombination" },
  ...overrides,
});

describe("Variant management helpers", () => {
  it("creates searchable text from names, effective options, and origins", () => {
    const namedVariant = variant({ name: "Classic" });
    const optionVariant = variant({ effectiveOptions: ["Players/4"] });

    expect(searchableTextOfVariant(namedVariant)).toContain("classic");
    expect(searchableTextOfVariant(optionVariant)).toContain("players/4");
    expect(searchableTextOfVariant(optionVariant)).toContain("option combination");
  });

  it("supports the individual table filter predicates", () => {
    const includedVariant = variant({ isActive: true });
    const hiddenVariant = variant({ isActive: false });

    expect(hasEffectiveOption(includedVariant, "all")).toBe(true);
    expect(hasEffectiveOption(includedVariant, "Players/2")).toBe(true);
    expect(hasEffectiveOption(includedVariant, "Players/4")).toBe(false);
    expect(hasOriginOfType(includedVariant, "cartesian")).toBe(true);
    expect(hasOriginOfType(includedVariant, "ruleset")).toBe(false);
    expect(hasVariantStatus(includedVariant, "included")).toBe(true);
    expect(hasVariantStatus(hiddenVariant, "hidden")).toBe(true);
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

  it("uses effective options as the primary label for unnamed variants", () => {
    expect(labelOfVariant(variant())).toBe("Board Size/9x9 · Players/2");
    expect(labelOfVariant(variant({ effectiveOptions: ["End Rules: Capture all the dogs"] }))).toBe(
      "End Rules: Capture all the dogs",
    );
    expect(
      labelOfVariant(variant({ effectiveOptions: ["End Rules: Capture at least five dogs"] })),
    ).toBe("End Rules: Capture at least five dogs");
    expect(labelOfVariant(variant({ effectiveOptions: [] }))).toBe("Default configuration");
    expect(labelOfVariant(variant({ name: "Classic" }))).toBe("Classic");
  });

  it("labels all three origin kinds", () => {
    expect(labelOfVariantOrigin({ kind: "defaultGame" })).toBe("Default game");
    expect(
      labelOfVariantOrigin({
        configurationIndex: 0,
        heading: "Classic",
        kind: "ruleset",
        rulesetDeclarationIndex: 0,
      }),
    ).toBe("Ruleset · Classic");
    expect(labelOfVariantOrigin({ combinationIndex: 1, kind: "cartesianCombination" })).toBe(
      "Option combination",
    );
  });
});
