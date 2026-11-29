import type { RouteStateOverrides } from "@/app/development/route-state-overrides.types";

// Add one entry for each navigable route. Trailing-slash aliases share a canonical route ID.
// Use null for normal behavior, or pending, not-loaded, not-found, or error to test route states.
const ROUTE_STATE_OVERRIDES = {
  "/": null,
  "/projects": null,
  "/projects/$idOfProject": null,
  "/projects/$idOfProject/edit": null,
  "/projects/$idOfProject/prototypes/$idOfPrototype": null,
  "/projects/$idOfProject/prototypes/$idOfPrototype/edit": null,
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant": null,
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit": null,
  "/projects/$idOfProject/prototypes/create": null,
  "/projects/create": null,
  "/settings": null,
} satisfies RouteStateOverrides;

// oxlint-disable-next-line import/no-default-export
export default ROUTE_STATE_OVERRIDES;
