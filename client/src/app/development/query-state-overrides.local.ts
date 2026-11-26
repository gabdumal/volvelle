import type { QueryStateOverrides } from "@/app/development/query-state-overrides.types";

// Set a resource query to pending to hold it before its API call, or null for normal behavior.
// Use a fresh Query cache when testing a query that may already have successful cached data.
const QUERY_STATE_OVERRIDES = {
  "projects:detail": null,
  "projects:list": null,
  "prototypes:detail": null,
  "prototypes:list": null,
} satisfies QueryStateOverrides;

// oxlint-disable-next-line import/no-default-export
export default QUERY_STATE_OVERRIDES;
