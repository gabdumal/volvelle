import { describe, expect, it } from "vite-plus/test";

import { SCHEMA_OF_ENTITY_ID } from "@/shared/api/schemas-of-entity";

describe("entity ID schema", () => {
  it("accepts non-empty IDs and rejects empty IDs", () => {
    expect(SCHEMA_OF_ENTITY_ID.safeParse("entity-1").success).toBe(true);
    expect(SCHEMA_OF_ENTITY_ID.safeParse("").success).toBe(false);
  });
});
