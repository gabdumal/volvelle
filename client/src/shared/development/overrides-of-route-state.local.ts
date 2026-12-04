import type { OverridesOfRouteState } from "@/shared/development/types-of-route-state-overrides";

// Add one entry for each navigable route. Trailing-slash aliases share a canonical route ID.
// Use null for normal behavior, or pending, not-loaded, not-found, or error to test route states.
const OVERRIDES_OF_ROUTE_STATE = {
  "/": null,
  "/projects": null,
  "/projects/$idOfProject": null,
  "/projects/$idOfProject/edit": null,
  "/projects/$idOfProject/prototypes/$idOfPrototype": null,
  "/projects/$idOfProject/prototypes/$idOfPrototype/edit": null,
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant": null,
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit": null,
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations": null,
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation":
    null,
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit":
    null,
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create": null,
  "/projects/$idOfProject/prototypes/create": null,
  "/projects/create": null,
  "/settings": null,
} satisfies OverridesOfRouteState;

// oxlint-disable-next-line import/no-default-export
export default OVERRIDES_OF_ROUTE_STATE;
