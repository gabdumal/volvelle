// This file is generated from Rust entity registry definitions.
// Do not edit manually; run `pnpm tauri:bindings` to regenerate it.

import type { DefinitionsOfDomain } from "@/lib/definitions-of-domain";

const definitionsOfProjectDomain = {
  "entity": {
    "name": {
      "singular": "project",
      "plural": "projects"
    },
    "fields": {
      "name": {
        "name": "name",
        "minGraphemes": 1,
        "maxGraphemes": 120
      },
      "description": {
        "name": "description",
        "maxGraphemes": 4000
      }
    }
  },
  "tableName": "projects",
  "routeName": "projects"
} as const satisfies DefinitionsOfDomain;

export { definitionsOfProjectDomain };
