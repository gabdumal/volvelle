import type { EntityKey } from "@/entities/entity-key";

interface RulesOfEntity {
  readonly description: { readonly minGraphemes: number; readonly maxGraphemes: number };
  readonly name: { readonly minGraphemes: number; readonly maxGraphemes: number };
}

interface DefinitionOfEntity<TKey extends EntityKey = EntityKey> {
  readonly capabilities: {
    readonly create: boolean;
    readonly update: boolean;
    readonly delete: boolean;
    readonly search: boolean;
  };
  readonly key: TKey;
  readonly names: { readonly singular: string; readonly plural: string };
  readonly rules: RulesOfEntity;
}

type GrammaticalNumberOfEntity = "singular" | "plural";

interface OptionsOfGetNameOfEntity {
  grammaticalNumber?: GrammaticalNumberOfEntity;
}

const getNameOfEntity = (
  definition: DefinitionOfEntity,
  { grammaticalNumber = "singular" }: OptionsOfGetNameOfEntity = {},
): string => definition.names[grammaticalNumber];

const defineEntity = <TDefinition extends DefinitionOfEntity>(
  definition: TDefinition,
): TDefinition => definition;

export { defineEntity, getNameOfEntity };
export type {
  DefinitionOfEntity,
  GrammaticalNumberOfEntity,
  OptionsOfGetNameOfEntity,
  RulesOfEntity,
};
