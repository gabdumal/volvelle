import type { ResponseOfPrototypeConfiguration } from "@/features/variants/model/prototype-configuration";
import type {
  ResponseOfAutomaticVariantMaterialization_Serialize,
  ResponseOfVariantCreationRequirements_Serialize,
  VariantInPrototypeList_Serialize,
} from "@/shared/api/generated/variants/commands";

import { IDS_OF_DEVELOPMENT_FIXTURES } from "@/shared/development/ids-of-development-fixtures";

const ID_OF_BOARD_SIZE_CATEGORY = "development-option-category-board-size";
const ID_OF_PLAYERS_CATEGORY = "development-option-category-players";
const ID_OF_BOARD_SIZE_7_BY_7 = "development-option-item-board-size-7x7";
const ID_OF_BOARD_SIZE_9_BY_9 = "development-option-item-board-size-9x9";
const ID_OF_PLAYERS_2 = "development-option-item-players-2";
const ID_OF_PLAYERS_4 = "development-option-item-players-4";
const ID_OF_DEFAULT_ORIGIN = "development-origin-default-game";
const ID_OF_BOARD_OPTIONS_ORIGIN = "development-origin-board-options";
const INDEX_OF_FIRST_DECLARATION = 0;
const INDEX_OF_SECOND_DECLARATION = 1;
const PRIORITY_OF_DEFAULT_OPTION = 10;
const PRIORITY_OF_NO_PREFERENCE = 0;

const VARIANT_CREATION_REQUIREMENTS = {
  categoriesOfOptions: [
    {
      declarationOrder: 0,
      heading: "Board Size",
      id: ID_OF_BOARD_SIZE_CATEGORY,
      idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
      items: [
        {
          arguments: [{ expression: "7", name: "dim" }],
          declarationOrder: 0,
          description: "A compact board.",
          headingsOfMenu: ["7 × 7"],
          id: ID_OF_BOARD_SIZE_7_BY_7,
          priority: 10,
          selection: "Board Size/7x7",
        },
        {
          arguments: [{ expression: "9", name: "dim" }],
          declarationOrder: 1,
          description: "A larger board.",
          headingsOfMenu: ["9 × 9"],
          id: ID_OF_BOARD_SIZE_9_BY_9,
          priority: 0,
          selection: "Board Size/9x9",
        },
      ],
      tag: "Board Size",
      tagsOfArguments: ["dim"],
    },
    {
      declarationOrder: 1,
      heading: "Players",
      id: ID_OF_PLAYERS_CATEGORY,
      idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
      items: [
        {
          arguments: [{ expression: "2", name: "players" }],
          declarationOrder: 0,
          description: "Two-player game.",
          headingsOfMenu: ["2 players"],
          id: ID_OF_PLAYERS_2,
          priority: 10,
          selection: "Players/2",
        },
        {
          arguments: [{ expression: "4", name: "players" }],
          declarationOrder: 1,
          description: "Four-player game.",
          headingsOfMenu: ["4 players"],
          id: ID_OF_PLAYERS_4,
          priority: 0,
          selection: "Players/4",
        },
      ],
      tag: "Players",
      tagsOfArguments: ["players"],
    },
  ],
  defaultOptionsInEffect: ["Board Size/7x7", "Players/2"],
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
  metadataOfGame: {
    countOfBoardSites: 49,
    countOfPlayers: 2,
    name: "Example Strategy Game",
  },
} satisfies ResponseOfVariantCreationRequirements_Serialize;

const PROTOTYPE_CONFIGURATION = {
  categoriesOfOptions: VARIANT_CREATION_REQUIREMENTS.categoriesOfOptions,
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
  originDefinitions: [
    {
      categories: [
        {
          idOfBaseOptionItem: ID_OF_BOARD_SIZE_7_BY_7,
          idOfOptionCategory: ID_OF_BOARD_SIZE_CATEGORY,
          idsOfAllowedOptionItems: [ID_OF_BOARD_SIZE_7_BY_7],
          selectionMode: "fixed",
        },
        {
          idOfBaseOptionItem: ID_OF_PLAYERS_2,
          idOfOptionCategory: ID_OF_PLAYERS_CATEGORY,
          idsOfAllowedOptionItems: [ID_OF_PLAYERS_2],
          selectionMode: "fixed",
        },
      ],
      declarationOrder: INDEX_OF_FIRST_DECLARATION,
      displayName: "Default Game",
      id: ID_OF_DEFAULT_ORIGIN,
      idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
      kind: "defaultGame",
      priority: PRIORITY_OF_DEFAULT_OPTION,
    },
    {
      categories: [
        {
          idOfBaseOptionItem: ID_OF_BOARD_SIZE_7_BY_7,
          idOfOptionCategory: ID_OF_BOARD_SIZE_CATEGORY,
          idsOfAllowedOptionItems: [ID_OF_BOARD_SIZE_7_BY_7, ID_OF_BOARD_SIZE_9_BY_9],
          selectionMode: "variation",
        },
        {
          idOfBaseOptionItem: ID_OF_PLAYERS_2,
          idOfOptionCategory: ID_OF_PLAYERS_CATEGORY,
          idsOfAllowedOptionItems: [ID_OF_PLAYERS_2],
          selectionMode: "fixed",
        },
      ],
      declarationOrder: INDEX_OF_SECOND_DECLARATION,
      displayName: "Board Options",
      id: ID_OF_BOARD_OPTIONS_ORIGIN,
      idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
      kind: "ruleset",
      priority: PRIORITY_OF_NO_PREFERENCE,
    },
  ],
} satisfies ResponseOfPrototypeConfiguration;

const VARIANT = {
  fingerprint: "development:strategy-game-default",
  id: IDS_OF_DEVELOPMENT_FIXTURES.variant,
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
  isActive: true,
  metadataOfGame: VARIANT_CREATION_REQUIREMENTS.metadataOfGame,
  name: "Standard board",
  notes: "The default configuration, also covered by the Board Options ruleset.",
  optionSelections: [
    { idOfOptionCategory: ID_OF_BOARD_SIZE_CATEGORY, idOfOptionItem: ID_OF_BOARD_SIZE_7_BY_7 },
    { idOfOptionCategory: ID_OF_PLAYERS_CATEGORY, idOfOptionItem: ID_OF_PLAYERS_2 },
  ],
  optionsInEffect: ["Board Size/7x7", "Players/2"],
  origins: [
    {
      displayName: "Default Game",
      idOfOriginDefinition: ID_OF_DEFAULT_ORIGIN,
      kind: "defaultGame",
    },
    {
      displayName: "Board Options",
      idOfOriginDefinition: ID_OF_BOARD_OPTIONS_ORIGIN,
      kind: "ruleset",
    },
  ],
} satisfies VariantInPrototypeList_Serialize;

const ALTERNATIVE_VARIANT = {
  ...VARIANT,
  fingerprint: "development:strategy-game-large-board",
  id: IDS_OF_DEVELOPMENT_FIXTURES.variantAlternative,
  isActive: false,
  metadataOfGame: { ...VARIANT.metadataOfGame, countOfBoardSites: 81 },
  name: "Large board",
  notes: "A non-default configuration that matches the Board Options ruleset.",
  optionSelections: [
    { idOfOptionCategory: ID_OF_BOARD_SIZE_CATEGORY, idOfOptionItem: ID_OF_BOARD_SIZE_9_BY_9 },
    { idOfOptionCategory: ID_OF_PLAYERS_CATEGORY, idOfOptionItem: ID_OF_PLAYERS_2 },
  ],
  optionsInEffect: ["Board Size/9x9", "Players/2"],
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
  metadataOfGame: { ...VARIANT.metadataOfGame, countOfPlayers: 4 },
  name: "Four-player configuration",
  notes: "A valid configuration not described by any named Origin Definition.",
  optionSelections: [
    { idOfOptionCategory: ID_OF_BOARD_SIZE_CATEGORY, idOfOptionItem: ID_OF_BOARD_SIZE_7_BY_7 },
    { idOfOptionCategory: ID_OF_PLAYERS_CATEGORY, idOfOptionItem: ID_OF_PLAYERS_4 },
  ],
  optionsInEffect: ["Board Size/7x7", "Players/4"],
  origins: [],
} satisfies VariantInPrototypeList_Serialize;

const VARIANTS_OF_PROTOTYPE = [VARIANT, ALTERNATIVE_VARIANT, VARIANT_WITHOUT_ORIGIN];
const EMPTY_VARIANTS_OF_PROTOTYPE: VariantInPrototypeList_Serialize[] = [];

const AUTOMATIC_VARIANT_MATERIALIZATION = {
  countOfAutomaticBaseConfigurations: 2,
  countOfFailedAutomaticBaseConfigurations: 0,
  countOfSuccessfulAutomaticBaseConfigurations: 2,
  diagnostics: [],
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
} satisfies ResponseOfAutomaticVariantMaterialization_Serialize;

// Inspection remains successful even when every automatic base configuration fails compilation.
const FAILED_AUTOMATIC_VARIANT_MATERIALIZATION = {
  countOfAutomaticBaseConfigurations: 2,
  countOfFailedAutomaticBaseConfigurations: 2,
  countOfSuccessfulAutomaticBaseConfigurations: 0,
  diagnostics: [
    {
      code: "VARIANT_COMPILATION_FAILED",
      details: "The default configuration could not be compiled.",
      message: "Ludii could not compile the Default Game configuration.",
      optionsOfRequest: ["Board Size/7x7", "Players/2"],
      origins: [
        {
          displayName: "Default Game",
          idOfOriginDefinition: ID_OF_DEFAULT_ORIGIN,
          kind: "defaultGame",
        },
      ],
      severity: "error",
    },
    {
      code: "VARIANT_COMPILATION_FAILED",
      details: "The ruleset base configuration could not be compiled.",
      message: "Ludii could not compile the Board Options base configuration.",
      optionsOfRequest: ["Board Size/9x9", "Players/2"],
      origins: [
        {
          displayName: "Board Options",
          idOfOriginDefinition: ID_OF_BOARD_OPTIONS_ORIGIN,
          kind: "ruleset",
        },
      ],
      severity: "error",
    },
  ],
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
} satisfies ResponseOfAutomaticVariantMaterialization_Serialize;

export {
  ALTERNATIVE_VARIANT,
  AUTOMATIC_VARIANT_MATERIALIZATION,
  EMPTY_VARIANTS_OF_PROTOTYPE,
  FAILED_AUTOMATIC_VARIANT_MATERIALIZATION,
  VARIANT,
  PROTOTYPE_CONFIGURATION,
  VARIANT_CREATION_REQUIREMENTS,
  VARIANT_WITHOUT_ORIGIN,
  VARIANTS_OF_PROTOTYPE,
};
