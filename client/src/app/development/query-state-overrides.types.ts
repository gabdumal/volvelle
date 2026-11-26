type DevelopmentQueryState = "pending";
type QueryIdOfDevelopmentQuery = "projects:detail" | "projects:list";
type QueryStateOverrides = Record<QueryIdOfDevelopmentQuery, DevelopmentQueryState | null>;

export type { DevelopmentQueryState, QueryIdOfDevelopmentQuery, QueryStateOverrides };
