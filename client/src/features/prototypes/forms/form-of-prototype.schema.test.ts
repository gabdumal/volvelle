import { describe, expect, it } from "vite-plus/test";

import { sourceFileNameSchema } from "@/features/prototypes/forms/form-of-prototype.schema";
import { RULES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/rules";

const MAX_SOURCE_FILE_NAME_GRAPHEMES = RULES_OF_PROTOTYPE.sourceFileName.maxGraphemes;
const FAMILY_EMOJI = "👨‍👩‍👧‍👦";

describe("Prototype source filename schema", () => {
  it("trims surrounding whitespace without sanitizing the user's characters", () => {
    const result = sourceFileNameSchema.safeParse("  Chess? / 960.LUD  ");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBe("Chess? / 960.LUD");
    }
  });

  it("requires a non-empty filename", () => {
    const result = sourceFileNameSchema.safeParse("   ");

    expect(result.success).toBe(false);
  });

  it("accepts a name without an extension because Rust adds .lud", () => {
    expect(sourceFileNameSchema.safeParse("Chess 960").success).toBe(true);
  });

  it("limits filenames by extended grapheme clusters", () => {
    const exactLimit = FAMILY_EMOJI.repeat(MAX_SOURCE_FILE_NAME_GRAPHEMES);
    // oxlint-disable-next-line no-magic-numbers
    const tooLong = FAMILY_EMOJI.repeat(MAX_SOURCE_FILE_NAME_GRAPHEMES + 1);

    expect(sourceFileNameSchema.safeParse(exactLimit).success).toBe(true);
    expect(sourceFileNameSchema.safeParse(tooLong).success).toBe(false);
  });
});
