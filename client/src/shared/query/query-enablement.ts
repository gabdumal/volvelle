const IDS_OF_DISABLED_QUERIES = new Set<string>();

/** Development scenarios use disabled observers to expose a genuine idle query state. */
const setIdsOfDisabledQueries = (idsOfQueries: readonly string[]): void => {
  IDS_OF_DISABLED_QUERIES.clear();

  for (const idOfQuery of idsOfQueries) {
    IDS_OF_DISABLED_QUERIES.add(idOfQuery);
  }
};

const isQueryEnabled = (idOfQuery: string): boolean => !IDS_OF_DISABLED_QUERIES.has(idOfQuery);

export { isQueryEnabled, setIdsOfDisabledQueries };
