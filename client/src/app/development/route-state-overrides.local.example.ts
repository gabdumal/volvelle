// oxlint-disable no-undefined

import type { RouteStateOverrides } from "@/app/development/route-state-overrides.types";

// Copy this file to route-state-overrides.local.ts and select any routes to hold pending.
// Route IDs are checked against the generated TanStack Router route tree.
const ROUTE_STATE_OVERRIDES = {
  "/": undefined,
  "/projects/": undefined,
  "/projects/$idOfProject": "pending",
  "/projects/$idOfProject/edit": "pending",
  "/projects/create": "pending",
  "/settings": undefined,
} satisfies RouteStateOverrides;

// oxlint-disable-next-line import/no-default-export
export default ROUTE_STATE_OVERRIDES;
