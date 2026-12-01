import { describe, expect, it } from "vite-plus/test";

import { createSchemaOfEntityName } from "@/shared/forms/schemas/schema-of-entity-name";

const RULES_OF_NAME = {
  maxGraphemes: 40,
  minGraphemes: 1,
};

describe("Entity-name schema", () => {
  it("uses a lowercase common noun in validation messages", () => {
    const schema = createSchemaOfEntityName("project", RULES_OF_NAME);
    const result = schema.safeParse("");

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        "The name of the project must contain between 1 and 40 graphemes.",
      );
    }
  });
});
