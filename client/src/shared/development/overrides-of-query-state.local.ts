import type { OverridesOfQueryState } from "@/shared/development/types-of-query-state-overrides";

// Set a resource query to pending to hold it before its API call, or null for normal behavior.
// Use a fresh Query cache when testing a query that may already have successful cached data.
const OVERRIDES_OF_QUERY_STATE = {
  "projects:detail": null,
  "projects:list": null,
  "prototypes:detail": null,
  "prototypes:list": null,
} satisfies OverridesOfQueryState;

// oxlint-disable-next-line import/no-default-export
export default OVERRIDES_OF_QUERY_STATE;
