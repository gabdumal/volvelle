interface DefinitionsOfDomain<
  F extends Record<string, FieldDefinition> = Record<string, FieldDefinition>,
> {
  entity: {
    fields: F;
    name: {
      plural: string;
      singular: string;
    };
  };
  routeName: string;
  tableName: string;
}

/** Metadata for one form control; `name` is its HTML `name` attribute. */
interface FieldDefinition {
  [metadata: string]: unknown;
  name: string;
}

export type { DefinitionsOfDomain };
