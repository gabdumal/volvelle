import { describe, expect, it } from "vite-plus/test";

import type { ResponseOfPrototypeDetails } from "@/shared/api/generated/prototypes/commands";

import {
  SCHEMA_OF_FORM_OF_PROTOTYPE,
  getValuesOfFormOfPrototype,
  schemaOfSourceFileName,
} from "@/features/prototypes/forms/schemas/schema-of-form-of-prototype";
import { RULES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/rules";

const MAX_GRAPHEMES_OF_NAME_OF_SOURCE_FILE = RULES_OF_PROTOTYPE.nameOfSourceFile.maxGraphemes;
const ONE_ADDITIONAL_GRAPHEME = 1;
const FAMILY_EMOJI = "👨‍👩‍👧‍👦";
const PROTOTYPE_DETAILS: ResponseOfPrototypeDetails = {
  content: "(game Chess)",
  id: "prototype-id",
  idOfProject: "project-id",
  name: "Chess",
  nameOfSourceFile: "Chess.lud",
  notes: "Original rules",
};

describe("Prototype form schema", () => {
  it("retains the source filename in values used by the edit form", () => {
    const defaultValues = getValuesOfFormOfPrototype(PROTOTYPE_DETAILS);
    const valuesWithUpdatedFilename = {
      ...defaultValues,
      nameOfSourceFile: "Chess-revised.lud",
    };

    expect(defaultValues.nameOfSourceFile).toBe(PROTOTYPE_DETAILS.nameOfSourceFile);
    expect(SCHEMA_OF_FORM_OF_PROTOTYPE.safeParse(valuesWithUpdatedFilename).success).toBe(true);
  });
});

describe("Prototype source filename schema", () => {
  it("trims surrounding whitespace without sanitizing the user's characters", () => {
    const result = schemaOfSourceFileName.safeParse("  Chess? / 960.LUD  ");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBe("Chess? / 960.LUD");
    }
  });

  it("requires a non-empty filename", () => {
    const result = schemaOfSourceFileName.safeParse("   ");

    expect(result.success).toBe(false);
  });

  it("accepts a name without an extension because Rust adds .lud", () => {
    expect(schemaOfSourceFileName.safeParse("Chess 960").success).toBe(true);
  });

  it("limits filenames by extended grapheme clusters", () => {
    const exactLimit = FAMILY_EMOJI.repeat(MAX_GRAPHEMES_OF_NAME_OF_SOURCE_FILE);
    const tooLong = FAMILY_EMOJI.repeat(
      MAX_GRAPHEMES_OF_NAME_OF_SOURCE_FILE + ONE_ADDITIONAL_GRAPHEME,
    );

    expect(schemaOfSourceFileName.safeParse(exactLimit).success).toBe(true);
    expect(schemaOfSourceFileName.safeParse(tooLong).success).toBe(false);
  });
});
