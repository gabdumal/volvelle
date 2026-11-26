import type { QueryStateOverrides } from "@/app/development/query-state-overrides.types";

// Configure development-only query states here. Query IDs identify shared feature resources, not
// routes or individual entity IDs. "projects:list" affects every consumer of the Projects list
// query; "projects:detail" affects every Project detail query, regardless of the Project ID.
// Set an entry to "pending" to keep its query function unresolved before the API call, or null for
// normal behavior. A fresh application/query cache is needed when testing after data was cached.
const QUERY_STATE_OVERRIDES = {
  "projects:detail": null,
  "projects:list": null,
} satisfies QueryStateOverrides;

// oxlint-disable-next-line import/no-default-export
export default QUERY_STATE_OVERRIDES;
