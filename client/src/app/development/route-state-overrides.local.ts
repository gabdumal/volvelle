import type { RouteStateOverrides } from "@/app/development/route-state-overrides.types";

// Copy this file to route-state-overrides.local.ts to configure development-only route states.
// Route IDs are canonicalized by removing a trailing slash, so /projects and /projects/ share one entry.
// The same rule applies to /projects/$idOfProject and /projects/$idOfProject/.
// Every distinct navigable route must be listed. Use null for normal behavior, "pending" to hold its loader, or "not-found" to exercise its Router not-found boundary.
const ROUTE_STATE_OVERRIDES = {
  "/": null,
  "/projects": null,
  "/projects/$idOfProject": null,
  "/projects/$idOfProject/edit": null,
  "/projects/create": null,
  "/settings": null,
} satisfies RouteStateOverrides;

// oxlint-disable-next-line import/no-default-export
export default ROUTE_STATE_OVERRIDES;
