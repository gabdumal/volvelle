import { describe, expect, it } from "vite-plus/test";

import type {
  RequestToCreateVariant_Deserialize,
  ResponseOfVariantCreation_Serialize,
  VariantInPrototypeList_Serialize,
} from "@/shared/api/generated/variants/commands";

import {
  SCHEMA_OF_PROTOTYPE_CONFIGURATION,
  SCHEMA_OF_REQUEST_TO_CREATE_VARIANT,
  SCHEMA_OF_VARIANT_CREATION,
  SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS,
  SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST,
  SCHEMA_OF_VARIANT_UPDATE,
} from "@/features/variants/data-access/schemas-of-variant";
import {
  PROTOTYPE_CONFIGURATION,
  VARIANT,
  VARIANT_CREATION_REQUIREMENTS,
} from "@/features/variants/development/fixtures-of-variant";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";

const CREATE_REQUEST: RequestToCreateVariant_Deserialize = {
  idOfPrototype: VARIANT_CREATION_REQUIREMENTS.idOfPrototype,
  isActive: true,
  name: "Configured variant",
  notes: "Designer notes",
  optionSelections: VARIANT.optionSelections,
};

const CREATION: ResponseOfVariantCreation_Serialize = {
  alreadyExisted: false,
  variant: VARIANT,
};

const INCREMENT_OF_GRAPHEME_LIMIT = 1;
const COUNT_OF_RULE_ORIGINS = 2;

describe("Variant list and update schemas", () => {
  it("accepts a serialized variant with no origin attribution", () => {
    expect(SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST.safeParse({ ...VARIANT, origins: [] }).success).toBe(
      true,
    );
  });

  it("accepts multiple origin attributions", () => {
    const variantWithMultipleOrigins: VariantInPrototypeList_Serialize = {
      ...VARIANT,
      origins: [
        ...VARIANT.origins,
        {
          displayName: "Additional Rules",
          idOfOriginDefinition: "origin-additional",
          kind: "ruleset",
        },
      ],
    };

    expect(SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST.safeParse(variantWithMultipleOrigins).success).toBe(
      true,
    );
  });

  it("represents one base configuration attributed to multiple origins", () => {
    const countOfRuleOrigins = VARIANT.origins.filter((origin) => origin.kind === "ruleset").length;

    expect(countOfRuleOrigins).toBe(COUNT_OF_RULE_ORIGINS);
    expect(VARIANT.optionSelections).toEqual(
      VARIANT_CREATION_REQUIREMENTS.options.map((option) => ({
        idOfOption: option.id,
        idOfOptionItem: VARIANT_CREATION_REQUIREMENTS.defaultOriginDefinition.options.find(
          (definition) => definition.idOfOption === option.id,
        )?.idOfBaseItem,
      })),
    );
    expect(SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST.safeParse(VARIANT).success).toBe(true);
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

  it("validates the independent variant update response shape", () => {
    expect(SCHEMA_OF_VARIANT_UPDATE.safeParse(VARIANT).success).toBe(true);
  });
});

describe("Variant creation requirements schema", () => {
  it("validates the Default game origin and option–item definitions", () => {
    expect(
      SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS.safeParse(VARIANT_CREATION_REQUIREMENTS).success,
    ).toBe(true);
    expect(VARIANT_CREATION_REQUIREMENTS).not.toHaveProperty("metadataOfGame");
    expect(VARIANT_CREATION_REQUIREMENTS).not.toHaveProperty("defaultOptions");
  });

  it("requires a Default game origin definition", () => {
    const { defaultOriginDefinition: _defaultOriginDefinition, ...requirements } =
      VARIANT_CREATION_REQUIREMENTS;
    expect(SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS.safeParse(requirements).success).toBe(false);
  });
});

describe("Prototype configuration reference schema", () => {
  it("accepts options, items, and read-only origin definitions", () => {
    expect(SCHEMA_OF_PROTOTYPE_CONFIGURATION.safeParse(PROTOTYPE_CONFIGURATION).success).toBe(true);
  });

  it("validates fixed and variation option definitions within origins", () => {
    const variableOrigin = {
      ...PROTOTYPE_CONFIGURATION,
      originDefinitions: PROTOTYPE_CONFIGURATION.originDefinitions.map((origin) => ({
        ...origin,
        options: origin.options.map((option) => ({
          ...option,
          idsOfAllowedItems: [option.idOfBaseItem, "option-item-another"],
          selectionMode: "variation" as const,
        })),
      })),
    };

    expect(SCHEMA_OF_PROTOTYPE_CONFIGURATION.safeParse(variableOrigin).success).toBe(true);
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

  it("validates the created/reused variant response and its idempotency flag", () => {
    expect(SCHEMA_OF_VARIANT_CREATION.safeParse(CREATION).success).toBe(true);
    expect(
      SCHEMA_OF_VARIANT_CREATION.safeParse({ ...CREATION, alreadyExisted: "yes" }).success,
    ).toBe(false);
  });
});
