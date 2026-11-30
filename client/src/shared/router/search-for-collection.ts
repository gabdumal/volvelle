import { z } from "zod";

const DEFAULT_SEARCH_OF_COLLECTION = { searchTerm: "" };

const SCHEMA_OF_SEARCH_OF_COLLECTION = z.object({
  searchTerm: z.string().default(""),
});

type ReplacementOfCollectionSearch = (termOfSearch: string) => Promise<unknown>;

const createHandlerForChangingCollectionSearch =
  (replaceSearch: ReplacementOfCollectionSearch) =>
  (termOfSearch: string): void => {
    replaceSearch(termOfSearch).catch(() => {
      // A later keystroke can supersede an earlier search navigation.
      // The latest committed route state remains the source of truth.
    });
  };

export {
  createHandlerForChangingCollectionSearch,
  DEFAULT_SEARCH_OF_COLLECTION,
  SCHEMA_OF_SEARCH_OF_COLLECTION,
};
