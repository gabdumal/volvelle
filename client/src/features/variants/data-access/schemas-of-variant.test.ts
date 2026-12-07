import { describe, expect, it } from "vite-plus/test";

import type {
  DtoOfVariant,
  DtoOfVariantCatalogue,
  DtoOfVariantCreation,
  InspectionOfPrototype,
  RequestToCreateVariant,
} from "@/shared/api/generated/variants/commands";

import {
  SCHEMA_OF_CATALOGUE_OF_VARIANTS,
  SCHEMA_OF_REQUEST_TO_CREATE_VARIANT,
  SCHEMA_OF_VARIANT,
  SCHEMA_OF_VARIANT_CREATION,
} from "@/features/variants/data-access/schemas-of-variant";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";

const ID_OF_PROTOTYPE = "prototype-id";
const ID_OF_OPTION_CATEGORY = "option-category-board-size";
const ID_OF_OPTION_ITEM = "option-item-9x9";
const ID_OF_DEFAULT_ORIGIN = "origin-definition-default";
const INCREMENT_OF_GRAPHEME_LIMIT = 1;

const OPTION_SELECTION = {
  idOfOptionCategory: ID_OF_OPTION_CATEGORY,
  idOfOptionItem: ID_OF_OPTION_ITEM,
};

const ORIGIN = {
  displayName: "Default Game",
  idOfOriginDefinition: ID_OF_DEFAULT_ORIGIN,
  kind: "defaultGame",
} as const;

const INSPECTION = {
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
  metadataOfGame: { countOfBoardSites: 81, countOfPlayers: 2, name: "Tic-Tac-Toe" },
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
      declarationOrder: 0,
      displayName: "Default Game",
      id: ID_OF_DEFAULT_ORIGIN,
      idOfPrototype: ID_OF_PROTOTYPE,
      kind: "defaultGame",
      priority: 0,
    },
  ],
} satisfies InspectionOfPrototype;

const variant: DtoOfVariant = {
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

const catalogue: DtoOfVariantCatalogue = {
  countOfAutomaticBaseConfigurations: 1,
  countOfFailedAutomaticBaseConfigurations: 0,
  countOfSuccessfulAutomaticBaseConfigurations: 1,
  diagnostics: [],
  idOfPrototype: ID_OF_PROTOTYPE,
  inspection: INSPECTION,
  variants: [variant],
};

const createRequest: RequestToCreateVariant = {
  idOfPrototype: ID_OF_PROTOTYPE,
  isActive: true,
  name: "Configured Variant",
  notes: "Designer notes",
  optionSelections: [OPTION_SELECTION],
};

const creation: DtoOfVariantCreation = { alreadyExisted: false, variant };

describe("Variant response schemas", () => {
  it("accepts a Variant with no Origins", () => {
    expect(SCHEMA_OF_VARIANT.safeParse({ ...variant, origins: [] }).success).toBe(true);
  });

  it("accepts multiple named Origins and complete option selections", () => {
    const withMultipleOrigins = {
      ...variant,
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

    expect(SCHEMA_OF_VARIANT.safeParse(withMultipleOrigins).success).toBe(true);
  });

  it("rejects names exceeding the domain grapheme limit", () => {
    const overlongName = "x".repeat(
      RULES_OF_VARIANT.name.maxGraphemes + INCREMENT_OF_GRAPHEME_LIMIT,
    );

    expect(SCHEMA_OF_VARIANT.safeParse({ ...variant, name: overlongName }).success).toBe(false);
  });

  it("rejects notes exceeding the domain grapheme limit", () => {
    const overlongNotes = "x".repeat(
      RULES_OF_VARIANT.notes.maxGraphemes + INCREMENT_OF_GRAPHEME_LIMIT,
    );

    expect(SCHEMA_OF_VARIANT.safeParse({ ...variant, notes: overlongNotes }).success).toBe(false);
  });
});

describe("Variant catalogue schema", () => {
  it("validates inspection, option categories, items, and Origin Definitions", () => {
    expect(SCHEMA_OF_CATALOGUE_OF_VARIANTS.safeParse(catalogue).success).toBe(true);
  });

  it("accepts an empty Variant catalogue with automatic generation diagnostics", () => {
    const emptyCatalogue = {
      ...catalogue,
      countOfAutomaticBaseConfigurations: 1,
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
      variants: [],
    };

    expect(SCHEMA_OF_CATALOGUE_OF_VARIANTS.safeParse(emptyCatalogue).success).toBe(true);
  });
});

describe("Variant creation schemas", () => {
  it("accepts a complete create request", () => {
    expect(SCHEMA_OF_REQUEST_TO_CREATE_VARIANT.safeParse(createRequest).success).toBe(true);
  });

  it("allows an omitted optional name and rejects unknown request fields", () => {
    const requestWithoutName: RequestToCreateVariant = {
      idOfPrototype: createRequest.idOfPrototype,
      isActive: createRequest.isActive,
      notes: createRequest.notes,
      optionSelections: createRequest.optionSelections,
    };
    const requestWithUnknownField = { ...createRequest, unknown: true };

    expect(SCHEMA_OF_REQUEST_TO_CREATE_VARIANT.safeParse(requestWithoutName).success).toBe(true);
    expect(SCHEMA_OF_REQUEST_TO_CREATE_VARIANT.safeParse(requestWithUnknownField).success).toBe(
      false,
    );
  });

  it("validates the created/reused Variant response", () => {
    expect(SCHEMA_OF_VARIANT_CREATION.safeParse(creation).success).toBe(true);
    expect(
      SCHEMA_OF_VARIANT_CREATION.safeParse({ ...creation, alreadyExisted: "yes" }).success,
    ).toBe(false);
  });
});
