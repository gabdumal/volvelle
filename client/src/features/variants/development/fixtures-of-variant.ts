import type {
  OptionOfPrototype_Serialize,
  OriginDefinitionOfPrototype,
  ResponseOfPrototypeConfiguration_Serialize,
  ResponseOfVariantCreationRequirements_Serialize,
  VariantInPrototypeList_Serialize,
} from "@/shared/api/generated/variants/commands";

import { IDS_OF_DEVELOPMENT_FIXTURES } from "@/shared/development/ids-of-development-fixtures";

const ID_OF_BOARD_SIZE_OPTION = "development-option-board-size";
const ID_OF_PLAYERS_OPTION = "development-option-players";
const ID_OF_BOARD_SIZE_7_BY_7 = "development-option-item-board-size-7x7";
const ID_OF_BOARD_SIZE_9_BY_9 = "development-option-item-board-size-9x9";
const ID_OF_PLAYERS_2 = "development-option-item-players-2";
const ID_OF_PLAYERS_4 = "development-option-item-players-4";
const ID_OF_DEFAULT_ORIGIN = "development-origin-default-game";
const ID_OF_BOARD_OPTIONS_ORIGIN = "development-origin-board-options";
const ID_OF_CLASSIC_RULES_ORIGIN = "development-origin-classic-rules";
const INDEX_OF_FIRST_DECLARATION = 0;
const INDEX_OF_SECOND_DECLARATION = 1;
const INDEX_OF_THIRD_DECLARATION = 2;

const OPTIONS: OptionOfPrototype_Serialize[] = [
  {
    declarationOrder: INDEX_OF_FIRST_DECLARATION,
    id: ID_OF_BOARD_SIZE_OPTION,
    idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
    items: [
      {
        declarationOrder: INDEX_OF_FIRST_DECLARATION,
        description: "A compact board.",
        id: ID_OF_BOARD_SIZE_7_BY_7,
        name: "7 × 7",
      },
      {
        declarationOrder: INDEX_OF_SECOND_DECLARATION,
        description: "A larger board.",
        id: ID_OF_BOARD_SIZE_9_BY_9,
        name: "9 × 9",
      },
    ],
    name: "Board Size",
  },
  {
    declarationOrder: INDEX_OF_SECOND_DECLARATION,
    id: ID_OF_PLAYERS_OPTION,
    idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
    items: [
      {
        declarationOrder: INDEX_OF_FIRST_DECLARATION,
        description: "Two-player game.",
        id: ID_OF_PLAYERS_2,
        name: "2 players",
      },
      {
        declarationOrder: INDEX_OF_SECOND_DECLARATION,
        description: "Four-player game.",
        id: ID_OF_PLAYERS_4,
        name: "4 players",
      },
    ],
    name: "Players",
  },
];

const DEFAULT_ORIGIN_DEFINITION = {
  declarationOrder: INDEX_OF_FIRST_DECLARATION,
  displayName: "Default game",
  id: ID_OF_DEFAULT_ORIGIN,
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
  kind: "defaultGame",
  options: [
    {
      idOfBaseItem: ID_OF_BOARD_SIZE_7_BY_7,
      idOfOption: ID_OF_BOARD_SIZE_OPTION,
      idsOfAllowedItems: [ID_OF_BOARD_SIZE_7_BY_7],
      selectionMode: "fixed",
    },
    {
      idOfBaseItem: ID_OF_PLAYERS_2,
      idOfOption: ID_OF_PLAYERS_OPTION,
      idsOfAllowedItems: [ID_OF_PLAYERS_2],
      selectionMode: "fixed",
    },
  ],
} satisfies OriginDefinitionOfPrototype;

const BOARD_OPTIONS_ORIGIN = {
  declarationOrder: INDEX_OF_SECOND_DECLARATION,
  displayName: "Board Options",
  id: ID_OF_BOARD_OPTIONS_ORIGIN,
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
  kind: "ruleset",
  options: [
    {
      idOfBaseItem: ID_OF_BOARD_SIZE_7_BY_7,
      idOfOption: ID_OF_BOARD_SIZE_OPTION,
      idsOfAllowedItems: [ID_OF_BOARD_SIZE_7_BY_7, ID_OF_BOARD_SIZE_9_BY_9],
      selectionMode: "variation",
    },
    {
      idOfBaseItem: ID_OF_PLAYERS_2,
      idOfOption: ID_OF_PLAYERS_OPTION,
      idsOfAllowedItems: [ID_OF_PLAYERS_2],
      selectionMode: "fixed",
    },
  ],
} satisfies OriginDefinitionOfPrototype;

const CLASSIC_RULES_ORIGIN = {
  declarationOrder: INDEX_OF_THIRD_DECLARATION,
  displayName: "Classic Rules",
  id: ID_OF_CLASSIC_RULES_ORIGIN,
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
  kind: "ruleset",
  options: [
    {
      idOfBaseItem: ID_OF_BOARD_SIZE_7_BY_7,
      idOfOption: ID_OF_BOARD_SIZE_OPTION,
      idsOfAllowedItems: [ID_OF_BOARD_SIZE_7_BY_7],
      selectionMode: "fixed",
    },
    {
      idOfBaseItem: ID_OF_PLAYERS_2,
      idOfOption: ID_OF_PLAYERS_OPTION,
      idsOfAllowedItems: [ID_OF_PLAYERS_2],
      selectionMode: "fixed",
    },
  ],
} satisfies OriginDefinitionOfPrototype;

const VARIANT_CREATION_REQUIREMENTS = {
  defaultOriginDefinition: DEFAULT_ORIGIN_DEFINITION,
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
  options: OPTIONS,
} satisfies ResponseOfVariantCreationRequirements_Serialize;

const PROTOTYPE_CONFIGURATION = {
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
  options: OPTIONS,
  originDefinitions: [DEFAULT_ORIGIN_DEFINITION, BOARD_OPTIONS_ORIGIN, CLASSIC_RULES_ORIGIN],
} satisfies ResponseOfPrototypeConfiguration_Serialize;

const VARIANT = {
  fingerprint: "development:strategy-game-default",
  id: IDS_OF_DEVELOPMENT_FIXTURES.variant,
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
  isActive: true,
  name: "Standard board",
  notes: "The default configuration, also covered by the Board Options ruleset.",
  optionSelections: [
    { idOfOption: ID_OF_BOARD_SIZE_OPTION, idOfOptionItem: ID_OF_BOARD_SIZE_7_BY_7 },
    { idOfOption: ID_OF_PLAYERS_OPTION, idOfOptionItem: ID_OF_PLAYERS_2 },
  ],
  origins: [
    {
      displayName: "Default game",
      idOfOriginDefinition: ID_OF_DEFAULT_ORIGIN,
      kind: "defaultGame",
    },
    {
      displayName: "Board Options",
      idOfOriginDefinition: ID_OF_BOARD_OPTIONS_ORIGIN,
      kind: "ruleset",
    },
    {
      displayName: "Classic Rules",
      idOfOriginDefinition: ID_OF_CLASSIC_RULES_ORIGIN,
      kind: "ruleset",
    },
  ],
} satisfies VariantInPrototypeList_Serialize;

const ALTERNATIVE_VARIANT = {
  ...VARIANT,
  fingerprint: "development:strategy-game-large-board",
  id: IDS_OF_DEVELOPMENT_FIXTURES.variantAlternative,
  isActive: false,
  name: "Large board",
  notes: "A non-default configuration that matches the Board Options ruleset.",
  optionSelections: [
    { idOfOption: ID_OF_BOARD_SIZE_OPTION, idOfOptionItem: ID_OF_BOARD_SIZE_9_BY_9 },
    { idOfOption: ID_OF_PLAYERS_OPTION, idOfOptionItem: ID_OF_PLAYERS_2 },
  ],
  origins: [
    {
      displayName: "Board Options",
      idOfOriginDefinition: ID_OF_BOARD_OPTIONS_ORIGIN,
      kind: "ruleset",
    },
  ],
} satisfies VariantInPrototypeList_Serialize;

const VARIANT_WITHOUT_ORIGIN = {
  ...VARIANT,
  fingerprint: "development:strategy-game-four-player",
  id: "development-variant-without-origin",
  isActive: false,
  name: "Four-player configuration",
  notes: "A valid configuration not described by any named origin definition.",
  optionSelections: [
    { idOfOption: ID_OF_BOARD_SIZE_OPTION, idOfOptionItem: ID_OF_BOARD_SIZE_7_BY_7 },
    { idOfOption: ID_OF_PLAYERS_OPTION, idOfOptionItem: ID_OF_PLAYERS_4 },
  ],
  origins: [],
} satisfies VariantInPrototypeList_Serialize;

const VARIANTS_OF_PROTOTYPE = [VARIANT, ALTERNATIVE_VARIANT, VARIANT_WITHOUT_ORIGIN];
const EMPTY_VARIANTS_OF_PROTOTYPE: VariantInPrototypeList_Serialize[] = [];

export {
  ALTERNATIVE_VARIANT,
  EMPTY_VARIANTS_OF_PROTOTYPE,
  VARIANT,
  PROTOTYPE_CONFIGURATION,
  VARIANT_CREATION_REQUIREMENTS,
  VARIANT_WITHOUT_ORIGIN,
  VARIANTS_OF_PROTOTYPE,
};
