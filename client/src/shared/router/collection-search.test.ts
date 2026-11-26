import { describe, expect, it, vi } from "vite-plus/test";

import {
  DEFAULT_SEARCH_OF_COLLECTION,
  SCHEMA_OF_SEARCH_OF_COLLECTION,
  createHandlerToChangeCollectionSearch,
} from "@/shared/router/collection-search";

describe("collection search helpers", () => {
  it("provides a shared default search value and schema", () => {
    expect(SCHEMA_OF_SEARCH_OF_COLLECTION.parse({})).toEqual(DEFAULT_SEARCH_OF_COLLECTION);
    expect(SCHEMA_OF_SEARCH_OF_COLLECTION.parse({ searchTerm: "chess" })).toEqual({
      searchTerm: "chess",
    });
  });

  it("delegates search changes to the route's replace navigation", () => {
    const replaceSearch = vi.fn(async (searchTerm: string) => await Promise.resolve(searchTerm));
    const handleSearchChange = createHandlerToChangeCollectionSearch(replaceSearch);

    handleSearchChange("chess");

    expect(replaceSearch).toHaveBeenCalledWith("chess");
  });
});
