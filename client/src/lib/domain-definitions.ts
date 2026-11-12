interface DomainDefinitions {
  entityNameInPlural: string;
  entityNameInSingular: string;
  routeName: string;
  tableName: string;
  fields: Record<string, object>;
}

export type { DomainDefinitions };
