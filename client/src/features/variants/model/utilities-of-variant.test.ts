import { describe, expect, it } from "vite-plus/test";

import {
  ALTERNATIVE_VARIANT,
  PROTOTYPE_CONFIGURATION,
  VARIANT,
  VARIANT_WITHOUT_ORIGIN,
} from "@/features/variants/development/fixtures-of-variant";
import {
  hasOptionSelection,
  hasOriginOfType,
  hasStatusOfVariant,
  searchableTextOfVariant,
} from "@/features/variants/model/utilities-of-variant";
import { EMPTY } from "@/shared/lib/utils";

const ID_OF_BOARD_SIZE_7_BY_7 = VARIANT.optionSelections[EMPTY].idOfOptionItem;
const ID_OF_BOARD_SIZE_9_BY_9 = ALTERNATIVE_VARIANT.optionSelections[EMPTY].idOfOptionItem;
const COUNT_OF_RULESET_ORIGINS = 2;
const COUNT_OF_VARIANTS_MATCHING_BOARD_OPTIONS = 2;

describe("Variant workspace filters and search", () => {
  it("filters by the origin associations returned by the backend", () => {
    expect(hasOriginOfType(VARIANT, "default")).toBe(true);
    expect(hasOriginOfType(VARIANT, "ruleset")).toBe(true);
    expect(hasOriginOfType(ALTERNATIVE_VARIANT, "default")).toBe(false);
    expect(hasOriginOfType(VARIANT_WITHOUT_ORIGIN, "unmatched")).toBe(true);
    expect(hasOriginOfType(VARIANT, "unmatched")).toBe(false);
  });

  it("keeps every overlapping origin association and shares a ruleset across variants", () => {
    const countOfRulesets = VARIANT.origins.filter((origin) => origin.kind === "ruleset").length;
    const countOfVariantsMatchingBoardOptions = [VARIANT, ALTERNATIVE_VARIANT].filter((variant) =>
      variant.origins.some((origin) => origin.displayName === "Board Options"),
    ).length;

    expect(countOfRulesets).toBe(COUNT_OF_RULESET_ORIGINS);
    expect(countOfVariantsMatchingBoardOptions).toBe(COUNT_OF_VARIANTS_MATCHING_BOARD_OPTIONS);
  });

  it("filters by selected items and activation state", () => {
    expect(hasOptionSelection(VARIANT, ID_OF_BOARD_SIZE_7_BY_7)).toBe(true);
    expect(hasOptionSelection(VARIANT, ID_OF_BOARD_SIZE_9_BY_9)).toBe(false);
    expect(hasOptionSelection(VARIANT, "all")).toBe(true);
    expect(hasStatusOfVariant(VARIANT, "included")).toBe(true);
    expect(hasStatusOfVariant(ALTERNATIVE_VARIANT, "hidden")).toBe(true);
  });

  it("searches variant names, selected option–item names, and returned origin names", () => {
    const searchableText = searchableTextOfVariant(VARIANT, PROTOTYPE_CONFIGURATION.options);

    expect(searchableText).toContain("standard board");
    expect(searchableText).toContain("board size 7 × 7".toLocaleLowerCase());
    expect(searchableText).toContain("players 2 players");
    expect(searchableText).toContain("classic rules");
  });
});
