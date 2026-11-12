// This file is generated from the Rust Project domain definitions.
// Do not edit manually; run `pnpm tauri:bindings` to regenerate it.

import type { DomainDefinitions } from "@/lib/domain-definitions";

const domainDefinitionsOfProject = {
  entityNameInPlural: "projects",
  entityNameInSingular: "project",
  fields: {
    description: {
      maxGraphemes: 4000,
      },
      name: {
          maxGraphemes: 120,
          minGraphemes: 1,
      },
  },
  routeName: "projects",
  tableName: "projects",
} as const satisfies DomainDefinitions;

export { domainDefinitionsOfProject };
