import type { RouteStateOverrides } from "@/app/development/route-state-overrides.types";

// Copy this file to route-state-overrides.local.ts to configure development-only route states.
// Route IDs are canonicalized by removing a trailing slash, so /projects and /projects/ share one entry.
// The same rule applies to /projects/$idOfProject and /projects/$idOfProject/.
// Every distinct navigable route must be listed. Use null for normal behavior, "pending" to hold its loader, "not-loaded" to simulate a recognized resource loading failure, "not-found" to exercise its Router not-found boundary, or "error" to throw an unexpected route error and exercise its error boundary. For Project detail and edit pages, configure /projects/$idOfProject and /projects/$idOfProject/edit respectively. The edit route has its own entity error boundary so its retry targets the edit route loader.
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
