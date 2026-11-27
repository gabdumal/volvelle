import { describe, expect, it } from "vite-plus/test";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import {
  countActivationStates,
  createActivationUpdates,
  filterVariants,
  labelOfVariant,
  labelOfVariantOrigin,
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
  it("filters using names and effective options", () => {
    const variants = [
      variant({ name: "Classic" }),
      variant({ effectiveOptions: ["Players/4"], id: "second-variant" }),
    ];
    const states = { [variants[0].id]: true, "second-variant": false };

    expect(
      filterVariants(variants, { origin: "all", query: "classic", status: "all" }, states).map(
        (item) => item.id,
      ),
    ).toEqual([variants[0].id]);
    expect(
      filterVariants(variants, { origin: "all", query: "players/4", status: "all" }, states).map(
        (item) => item.id,
      ),
    ).toEqual(["second-variant"]);
  });

  it("filters by included state and any provenance origin", () => {
    const variants = [
      variant({
        id: "default",
        isActive: true,
        origins: [{ kind: "defaultGame" }, { combinationIndex: 0, kind: "cartesianCombination" }],
      }),
      variant({
        id: "ruleset",
        origins: [
          {
            configurationIndex: 0,
            heading: "Classic",
            kind: "ruleset",
            rulesetDeclarationIndex: 0,
          },
        ],
      }),
    ];

    expect(
      filterVariants(variants, { origin: "cartesian", query: "", status: "included" }, {}).map(
        (item) => item.id,
      ),
    ).toEqual(["default"]);
    expect(
      filterVariants(variants, { origin: "ruleset", query: "", status: "hidden" }, {}).map(
        (item) => item.id,
      ),
    ).toEqual(["ruleset"]);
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
