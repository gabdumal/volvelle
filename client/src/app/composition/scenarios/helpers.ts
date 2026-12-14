import type {
  IdOfDevelopmentRoute,
  StateOfDevelopmentRoute,
} from "@/shared/development/registry-of-development-routes";
import type {
  OverrideOfDevelopmentRoute,
  OverridesOfEveryDevelopmentMutation,
} from "@/shared/development/types-of-development-scenarios";

const OVERRIDE_OF_PENDING_QUERY = { state: "pending" } as const;
const OVERRIDE_OF_IDLE_QUERY = { state: "idle" } as const;
const OVERRIDE_OF_ERROR_QUERY = {
  error: { message: "The query failed in this development scenario." },
  state: "error",
} as const;

const successfulQuery = <TData>(data: TData) => ({ data, state: "success" }) as const;

const queryWithRefreshError = <TData>(data: TData, message: string) =>
  ({
    data,
    error: { message },
    state: "refresh-error",
  }) as const;

const OVERRIDE_OF_ERROR_MUTATION = {
  error: { message: "This form submission failed in the active development scenario." },
  state: "error",
} as const;

const OVERRIDES_OF_ALL_FORM_SUBMISSIONS_ERROR = {
  "machine:update-trial-slot-preference": OVERRIDE_OF_ERROR_MUTATION,
  "projects:create": OVERRIDE_OF_ERROR_MUTATION,
  "projects:update": OVERRIDE_OF_ERROR_MUTATION,
  "prototypes:create": OVERRIDE_OF_ERROR_MUTATION,
  "prototypes:update": OVERRIDE_OF_ERROR_MUTATION,
  "simulations:create": OVERRIDE_OF_ERROR_MUTATION,
  "simulations:update-annotations": OVERRIDE_OF_ERROR_MUTATION,
  "variants:create": OVERRIDE_OF_ERROR_MUTATION,
  "variants:update-annotations": OVERRIDE_OF_ERROR_MUTATION,
} satisfies OverridesOfEveryDevelopmentMutation;

const createOverridesOfEveryRoute = (
  state: StateOfDevelopmentRoute,
): Record<IdOfDevelopmentRoute, OverrideOfDevelopmentRoute> => ({
  "/projects": { state },
  "/projects/$idOfProject": { state },
  "/projects/$idOfProject/edit": { state },
  "/projects/$idOfProject/prototypes/$idOfPrototype": { state },
  "/projects/$idOfProject/prototypes/$idOfPrototype/edit": { state },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant": { state },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit": { state },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations": { state },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation":
    {
      state,
    },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/edit":
    {
      state,
    },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create": {
    state,
  },
  "/projects/$idOfProject/prototypes/$idOfPrototype/variants/create": { state },
  "/projects/$idOfProject/prototypes/create": { state },
  "/projects/create": { state },
  "/settings": { state },
  "/simulations": { state },
});

export {
  OVERRIDE_OF_ERROR_QUERY,
  OVERRIDE_OF_IDLE_QUERY,
  OVERRIDE_OF_PENDING_QUERY,
  OVERRIDES_OF_ALL_FORM_SUBMISSIONS_ERROR,
  createOverridesOfEveryRoute,
  queryWithRefreshError,
  successfulQuery,
};
