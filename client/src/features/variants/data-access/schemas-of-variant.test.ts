// oxlint-disable no-magic-numbers

import { describe, expect, it } from "vite-plus/test";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { SCHEMA_OF_VARIANT } from "@/features/variants/data-access/schemas-of-variant";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";

const variant: DtoOfVariant = {
  fingerprint: "sha256:test",
  id: "variant-id",
  idOfPrototype: "prototype-id",
  isActive: true,
  metadataOfGame: { countOfBoardSites: null, countOfPlayers: 2, name: "Tic-Tac-Toe" },
  name: null,
  notes: "",
  optionsInEffect: [],
  origins: [{ kind: "defaultGame" }],
  primaryOrigin: { kind: "defaultGame" },
};

describe("Variant response schema", () => {
  it("accepts an unnamed variant", () => {
    expect(SCHEMA_OF_VARIANT.safeParse(variant).success).toBe(true);
  });

  it("rejects names exceeding the domain grapheme limit", () => {
    const overlongName = "x".repeat(RULES_OF_VARIANT.name.maxGraphemes + 1);

    expect(SCHEMA_OF_VARIANT.safeParse({ ...variant, name: overlongName }).success).toBe(false);
  });

  it("rejects notes exceeding the domain grapheme limit", () => {
    const overlongNotes = "x".repeat(RULES_OF_VARIANT.notes.maxGraphemes + 1);

    expect(SCHEMA_OF_VARIANT.safeParse({ ...variant, notes: overlongNotes }).success).toBe(false);
  });
});
