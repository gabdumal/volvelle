import type { OverridesOfQueryState } from "@/shared/development/types-of-query-state-overrides";

// Transitional configuration for the original pending-only query override mechanism.
// The unified scenario configuration is introduced separately and will replace this file later.
const OVERRIDES_OF_QUERY_STATE = {
  "projects:detail": null,
  "projects:list": null,
  "prototypes:detail": null,
  "prototypes:list": null,
  "simulations:agent-configurations": null,
  "simulations:agents-for-variant": null,
  "simulations:detail": null,
  "simulations:list-of-variant": null,
  "simulations:queue": null,
  "simulations:queue-status": null,
  "simulations:summary": null,
  "simulations:trials": null,
  "variants:catalogue": null,
} satisfies OverridesOfQueryState;

// oxlint-disable-next-line import/no-default-export
export default OVERRIDES_OF_QUERY_STATE;
