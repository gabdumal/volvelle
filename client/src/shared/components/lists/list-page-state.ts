const LIST_PAGE_PREVIEW_STATES = ["loading", "error", "empty", "no-results"] as const;

type ListPagePreviewState = (typeof LIST_PAGE_PREVIEW_STATES)[number];

export { LIST_PAGE_PREVIEW_STATES };
export type { ListPagePreviewState };
