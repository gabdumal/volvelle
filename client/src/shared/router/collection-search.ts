import { z } from "zod";

const DEFAULT_SEARCH_OF_COLLECTION = { searchTerm: "" };

const SCHEMA_OF_SEARCH_OF_COLLECTION = z.object({
  searchTerm: z.string().default(""),
});

type ReplaceCollectionSearch = (searchTerm: string) => Promise<unknown>;

const createHandlerToChangeCollectionSearch =
  (replaceSearch: ReplaceCollectionSearch) =>
  (searchTerm: string): void => {
    replaceSearch(searchTerm).catch(() => {
      // A later keystroke can supersede an earlier search navigation.
      // The latest committed route state remains the source of truth.
    });
  };

export {
  createHandlerToChangeCollectionSearch,
  DEFAULT_SEARCH_OF_COLLECTION,
  SCHEMA_OF_SEARCH_OF_COLLECTION,
};
