type DevelopmentQueryState = "pending";
type QueryIdOfDevelopmentQuery =
  | "projects:detail"
  | "projects:list"
  | "prototypes:detail"
  | "prototypes:list";
type QueryStateOverrides = Record<QueryIdOfDevelopmentQuery, DevelopmentQueryState | null>;

export type { DevelopmentQueryState, QueryIdOfDevelopmentQuery, QueryStateOverrides };
