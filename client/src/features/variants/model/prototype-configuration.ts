import type { OptionCategoryOfPrototype_Serialize } from "@/shared/api/generated/variants/commands";

type SelectionModeOfOriginDefinition = "fixed" | "variation";

interface CategoryOfOriginDefinition {
  idOfBaseOptionItem: string;
  idOfOptionCategory: string;
  idsOfAllowedOptionItems: string[];
  selectionMode: SelectionModeOfOriginDefinition;
}

interface OriginDefinitionOfPrototype {
  categories: CategoryOfOriginDefinition[];
  declarationOrder: number;
  displayName: string;
  id: string;
  idOfPrototype: string;
  kind: "defaultGame" | "ruleset";
  priority: number;
}

interface ResponseOfPrototypeConfiguration {
  categoriesOfOptions: OptionCategoryOfPrototype_Serialize[];
  idOfPrototype: string;
  originDefinitions: OriginDefinitionOfPrototype[];
}

export type {
  CategoryOfOriginDefinition,
  OriginDefinitionOfPrototype,
  ResponseOfPrototypeConfiguration,
  SelectionModeOfOriginDefinition,
};
