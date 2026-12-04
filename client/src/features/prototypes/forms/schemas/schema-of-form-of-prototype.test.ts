import { describe, expect, it } from "vite-plus/test";

import { schemaOfSourceFileName } from "@/features/prototypes/forms/schemas/schema-of-form-of-prototype";
import { RULES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/rules";

const MAX_GRAPHEMES_OF_NAME_OF_SOURCE_FILE = RULES_OF_PROTOTYPE.nameOfSourceFile.maxGraphemes;
const FAMILY_EMOJI = "👨‍👩‍👧‍👦";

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
    // oxlint-disable-next-line no-magic-numbers
    const tooLong = FAMILY_EMOJI.repeat(MAX_GRAPHEMES_OF_NAME_OF_SOURCE_FILE + 1);

    expect(schemaOfSourceFileName.safeParse(exactLimit).success).toBe(true);
    expect(schemaOfSourceFileName.safeParse(tooLong).success).toBe(false);
  });
});
