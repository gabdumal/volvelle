interface DefinitionsOfDomain {
  entity: {
    fields: Record<string, { [key: string]: unknown; name: string }>;
    name: {
      plural: string;
      singular: string;
    };
  };
  routeName: string;
  tableName: string;
}

export type { DefinitionsOfDomain };
