import type { IdOfDevelopmentQuery } from "@/shared/development/registry-of-development-queries";

type StateOfDevelopmentQuery = "pending";
type OverridesOfQueryState = Record<IdOfDevelopmentQuery, StateOfDevelopmentQuery | null>;

export type { StateOfDevelopmentQuery, IdOfDevelopmentQuery, OverridesOfQueryState };
