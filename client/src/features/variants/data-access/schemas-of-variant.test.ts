import { describe, expect, it } from "vite-plus/test";

import type { ResponseOfPrototypeConfiguration } from "@/features/variants/model/prototype-configuration";
import type {
  OptionSelection,
  RequestToCreateVariant_Deserialize,
  ResponseOfAutomaticVariantMaterialization_Serialize,
  ResponseOfVariantCreationRequirements_Serialize,
  ResponseOfVariantCreation_Serialize,
  VariantInPrototypeList_Serialize,
} from "@/shared/api/generated/variants/commands";

import {
  SCHEMA_OF_AUTOMATIC_VARIANT_MATERIALIZATION,
  SCHEMA_OF_PROTOTYPE_CONFIGURATION,
  SCHEMA_OF_REQUEST_TO_CREATE_VARIANT,
  SCHEMA_OF_VARIANT_CREATION,
  SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS,
  SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST,
  SCHEMA_OF_VARIANT_UPDATE,
} from "@/features/variants/data-access/schemas-of-variant";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";

const ID_OF_PROTOTYPE = "prototype-id";
const ID_OF_OPTION_CATEGORY = "option-category-board-size";
const ID_OF_OPTION_ITEM = "option-item-9x9";
const ID_OF_DEFAULT_ORIGIN = "origin-definition-default";
const INDEX_OF_FIRST_DECLARATION = 0;
const INCREMENT_OF_GRAPHEME_LIMIT = 1;
const PRIORITY_OF_DEFAULT_OPTION = 10;

const OPTION_SELECTION: OptionSelection = {
  idOfOptionCategory: ID_OF_OPTION_CATEGORY,
  idOfOptionItem: ID_OF_OPTION_ITEM,
};

const ORIGIN = {
  displayName: "Default Game",
  idOfOriginDefinition: ID_OF_DEFAULT_ORIGIN,
  kind: "defaultGame",
} as const;

const VARIANT: VariantInPrototypeList_Serialize = {
  fingerprint: "sha256:test",
  id: "variant-id",
  idOfPrototype: ID_OF_PROTOTYPE,
  isActive: true,
  metadataOfGame: { countOfBoardSites: null, countOfPlayers: 2, name: "Tic-Tac-Toe" },
  name: null,
  notes: "",
  optionSelections: [OPTION_SELECTION],
  optionsInEffect: [],
  origins: [ORIGIN],
};

const CREATION_REQUIREMENTS: ResponseOfVariantCreationRequirements_Serialize = {
  categoriesOfOptions: [
    {
      declarationOrder: 0,
      heading: "Board Size",
      id: ID_OF_OPTION_CATEGORY,
      idOfPrototype: ID_OF_PROTOTYPE,
      items: [
        {
          arguments: [],
          declarationOrder: 0,
          description: null,
          headingsOfMenu: ["9 × 9"],
          id: ID_OF_OPTION_ITEM,
          priority: 1,
          selection: "Board Size/9x9",
        },
      ],
      tag: "Board Size",
      tagsOfArguments: [],
    },
  ],
  defaultOptionsInEffect: ["Board Size/9x9"],
  idOfPrototype: ID_OF_PROTOTYPE,
  metadataOfGame: { countOfBoardSites: 81, countOfPlayers: 2, name: "Tic-Tac-Toe" },
};

const PROTOTYPE_CONFIGURATION: ResponseOfPrototypeConfiguration = {
  categoriesOfOptions: CREATION_REQUIREMENTS.categoriesOfOptions,
  idOfPrototype: ID_OF_PROTOTYPE,
  originDefinitions: [
    {
      categories: [
        {
          idOfBaseOptionItem: ID_OF_OPTION_ITEM,
          idOfOptionCategory: ID_OF_OPTION_CATEGORY,
          idsOfAllowedOptionItems: [ID_OF_OPTION_ITEM],
          selectionMode: "fixed",
        },
      ],
      declarationOrder: INDEX_OF_FIRST_DECLARATION,
      displayName: "Default Game",
      id: ID_OF_DEFAULT_ORIGIN,
      idOfPrototype: ID_OF_PROTOTYPE,
      kind: "defaultGame",
      priority: PRIORITY_OF_DEFAULT_OPTION,
    },
  ],
};

const AUTOMATIC_MATERIALIZATION: ResponseOfAutomaticVariantMaterialization_Serialize = {
  countOfAutomaticBaseConfigurations: 1,
  countOfFailedAutomaticBaseConfigurations: 0,
  countOfSuccessfulAutomaticBaseConfigurations: 1,
  diagnostics: [],
  idOfPrototype: ID_OF_PROTOTYPE,
};

const CREATE_REQUEST: RequestToCreateVariant_Deserialize = {
  idOfPrototype: ID_OF_PROTOTYPE,
  isActive: true,
  name: "Configured Variant",
  notes: "Designer notes",
  optionSelections: [OPTION_SELECTION],
};

const CREATION: ResponseOfVariantCreation_Serialize = {
  alreadyExisted: false,
  variant: VARIANT,
};

describe("Variant list and update schemas", () => {
  it("accepts a serialized Variant with no Origin attribution", () => {
    expect(SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST.safeParse({ ...VARIANT, origins: [] }).success).toBe(
      true,
    );
  });

  it("accepts multiple Origin attributions", () => {
    const variantWithMultipleOrigins = {
      ...VARIANT,
      origins: [
        ORIGIN,
        {
          ...ORIGIN,
          displayName: "Classic Rules",
          idOfOriginDefinition: "origin-classic",
          kind: "ruleset" as const,
        },
      ],
    };

    expect(SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST.safeParse(variantWithMultipleOrigins).success).toBe(
      true,
    );
  });

  it("requires serialized nullable fields to be present", () => {
    const { name: _name, ...variantWithoutName } = VARIANT;

    expect(SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST.safeParse(variantWithoutName).success).toBe(false);
  });

  it("rejects names exceeding the domain grapheme limit", () => {
    const overlongName = "x".repeat(
      RULES_OF_VARIANT.name.maxGraphemes + INCREMENT_OF_GRAPHEME_LIMIT,
    );

    expect(
      SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST.safeParse({ ...VARIANT, name: overlongName }).success,
    ).toBe(false);
  });

  it("rejects notes exceeding the domain grapheme limit", () => {
    const overlongNotes = "x".repeat(
      RULES_OF_VARIANT.notes.maxGraphemes + INCREMENT_OF_GRAPHEME_LIMIT,
    );

    expect(
      SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST.safeParse({ ...VARIANT, notes: overlongNotes }).success,
    ).toBe(false);
  });

  it("validates the independent Variant update response shape", () => {
    expect(SCHEMA_OF_VARIANT_UPDATE.safeParse(VARIANT).success).toBe(true);
  });
});

describe("Variant creation requirements schema", () => {
  it("validates only game metadata, default options, and Option Categories/Items", () => {
    expect(SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS.safeParse(CREATION_REQUIREMENTS).success).toBe(
      true,
    );
    expect(CREATION_REQUIREMENTS).not.toHaveProperty("originDefinitions");
  });

  it("requires every serializable nullable metadata field", () => {
    const { countOfBoardSites: _countOfBoardSites, ...metadataOfGame } =
      CREATION_REQUIREMENTS.metadataOfGame;
    const invalidRequirements = { ...CREATION_REQUIREMENTS, metadataOfGame };

    expect(SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS.safeParse(invalidRequirements).success).toBe(
      false,
    );
  });
});

describe("Prototype configuration reference schema", () => {
  it("accepts Option Categories and read-only Origin Definition rules", () => {
    expect(SCHEMA_OF_PROTOTYPE_CONFIGURATION.safeParse(PROTOTYPE_CONFIGURATION).success).toBe(true);
  });

  it("validates fixed and variable Origin Category rules", () => {
    const variableOrigin = {
      ...PROTOTYPE_CONFIGURATION,
      originDefinitions: PROTOTYPE_CONFIGURATION.originDefinitions.map((origin) => ({
        ...origin,
        categories: origin.categories.map((category) => ({
          ...category,
          idsOfAllowedOptionItems: [ID_OF_OPTION_ITEM, "option-item-another"],
          selectionMode: "variation" as const,
        })),
      })),
    };

    expect(SCHEMA_OF_PROTOTYPE_CONFIGURATION.safeParse(variableOrigin).success).toBe(true);
  });
});

describe("Automatic Variant materialization schema", () => {
  it("accepts counts and diagnostics independently of the Variant list", () => {
    expect(
      SCHEMA_OF_AUTOMATIC_VARIANT_MATERIALIZATION.safeParse(AUTOMATIC_MATERIALIZATION).success,
    ).toBe(true);
  });

  it("preserves failed configuration diagnostics when no variants were materialized", () => {
    const failedMaterialization = {
      ...AUTOMATIC_MATERIALIZATION,
      countOfFailedAutomaticBaseConfigurations: 1,
      countOfSuccessfulAutomaticBaseConfigurations: 0,
      diagnostics: [
        {
          code: "VARIANT_COMPILATION_FAILED",
          details: "The option combination could not be compiled.",
          message: "Ludii could not compile the requested configuration.",
          optionsOfRequest: ["Board Size/9x9"],
          origins: [ORIGIN],
          severity: "error" as const,
        },
      ],
    };

    expect(
      SCHEMA_OF_AUTOMATIC_VARIANT_MATERIALIZATION.safeParse(failedMaterialization).success,
    ).toBe(true);
  });
});

describe("Variant creation schemas", () => {
  it("accepts a complete create request and an omitted optional name", () => {
    const requestWithoutName: RequestToCreateVariant_Deserialize = {
      idOfPrototype: CREATE_REQUEST.idOfPrototype,
      isActive: CREATE_REQUEST.isActive,
      notes: CREATE_REQUEST.notes,
      optionSelections: CREATE_REQUEST.optionSelections,
    };

    expect(SCHEMA_OF_REQUEST_TO_CREATE_VARIANT.safeParse(CREATE_REQUEST).success).toBe(true);
    expect(SCHEMA_OF_REQUEST_TO_CREATE_VARIANT.safeParse(requestWithoutName).success).toBe(true);
  });

  it("rejects unknown create-request fields", () => {
    expect(
      SCHEMA_OF_REQUEST_TO_CREATE_VARIANT.safeParse({ ...CREATE_REQUEST, unknown: true }).success,
    ).toBe(false);
  });

  it("validates the created/reused Variant response and its idempotency flag", () => {
    expect(SCHEMA_OF_VARIANT_CREATION.safeParse(CREATION).success).toBe(true);
    expect(
      SCHEMA_OF_VARIANT_CREATION.safeParse({ ...CREATION, alreadyExisted: "yes" }).success,
    ).toBe(false);
  });
});
