// This file is generated from the Rust Project domain definitions.
// Do not edit manually; run `pnpm tauri:bindings` to regenerate it.

import type { DefinitionsOfDomain } from "@/lib/definitions-of-domain";

const definitionsOfProjectDomain = {
  entity: {
    fields: {
      description: {
        maxGraphemes: 4000,
        name: "description",
      },
      name: {
        maxGraphemes: 120,
        minGraphemes: 1,
        name: "name",
      },
    },
    name: { plural: "projects", singular: "project" },
  },
  routeName: "projects",
  tableName: "projects",
} as const satisfies DefinitionsOfDomain;

export { definitionsOfProjectDomain };
