type StateOfDevelopmentQuery = "pending";
type IdOfDevelopmentQuery =
  | "projects:detail"
  | "projects:list"
  | "prototypes:detail"
  | "prototypes:list";
type OverridesOfQueryState = Record<IdOfDevelopmentQuery, StateOfDevelopmentQuery | null>;

export type { StateOfDevelopmentQuery, IdOfDevelopmentQuery, OverridesOfQueryState };
