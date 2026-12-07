import { invoke } from "@tauri-apps/api/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { ResponseOfPrototypeConfiguration } from "@/features/variants/model/prototype-configuration";

import {
  ErrorFromVariantApi,
  apiOfVariant,
  isNotFoundErrorOfVariant,
} from "@/features/variants/data-access/api-of-variant";
import {
  type RequestToCreateVariant_Deserialize,
  type ResponseOfAutomaticVariantMaterialization_Serialize,
  type ResponseOfVariantCreationRequirements_Serialize,
  type ResponseOfVariantCreation_Serialize,
  type VariantInPrototypeList_Serialize,
  commands,
} from "@/shared/api/generated/variants/commands";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const ID_OF_PROTOTYPE = "prototype-id";
const ID_OF_OPTION_CATEGORY = "category-board-size";
const ID_OF_OPTION_ITEM = "item-9x9";

const REQUEST_TO_CREATE_VARIANT: RequestToCreateVariant_Deserialize = {
  idOfPrototype: ID_OF_PROTOTYPE,
  isActive: true,
  name: "Configured Variant",
  notes: "Designer notes",
  optionSelections: [
    {
      idOfOptionCategory: ID_OF_OPTION_CATEGORY,
      idOfOptionItem: ID_OF_OPTION_ITEM,
    },
  ],
};

const VARIANT: VariantInPrototypeList_Serialize = {
  fingerprint: "sha256:test",
  id: "variant-id",
  idOfPrototype: ID_OF_PROTOTYPE,
  isActive: true,
  metadataOfGame: { countOfBoardSites: null, countOfPlayers: 2, name: "Test game" },
  name: "Configured Variant",
  notes: "Designer notes",
  optionSelections: REQUEST_TO_CREATE_VARIANT.optionSelections,
  optionsInEffect: ["Board Size/9x9"],
  origins: [],
};

const CREATION_REQUIREMENTS: ResponseOfVariantCreationRequirements_Serialize = {
  categoriesOfOptions: [],
  defaultOptionsInEffect: [],
  idOfPrototype: ID_OF_PROTOTYPE,
  metadataOfGame: { countOfBoardSites: null, countOfPlayers: 2, name: "Test game" },
};

const PROTOTYPE_CONFIGURATION: ResponseOfPrototypeConfiguration = {
  categoriesOfOptions: [],
  idOfPrototype: ID_OF_PROTOTYPE,
  originDefinitions: [],
};

const AUTOMATIC_MATERIALIZATION: ResponseOfAutomaticVariantMaterialization_Serialize = {
  countOfAutomaticBaseConfigurations: 0,
  countOfFailedAutomaticBaseConfigurations: 0,
  countOfSuccessfulAutomaticBaseConfigurations: 0,
  diagnostics: [],
  idOfPrototype: ID_OF_PROTOTYPE,
};

const createResult = (alreadyExisted: boolean): ResponseOfVariantCreation_Serialize => ({
  alreadyExisted,
  variant: VARIANT,
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

const createErrorFromVariantApi = (code: string): ErrorFromVariantApi =>
  new ErrorFromVariantApi({ code, field: null, message: "Variant request failed." });

describe("Variant operation APIs", () => {
  it.each([false, true])(
    "returns the backend creation result when alreadyExisted is %s",
    async (alreadyExisted) => {
      const result = createResult(alreadyExisted);
      const createVariant = vi
        .spyOn(commands, "createVariant")
        .mockResolvedValue({ data: result, status: "ok" });

      await expect(apiOfVariant.create(REQUEST_TO_CREATE_VARIANT)).resolves.toEqual(result);
      expect(createVariant).toHaveBeenCalledWith(REQUEST_TO_CREATE_VARIANT);
    },
  );

  it("loads the Variant list without a composite inspection payload", async () => {
    const listVariants = vi
      .spyOn(commands, "listVariantsOfPrototype")
      .mockResolvedValue({ data: [VARIANT], status: "ok" });

    await expect(apiOfVariant.list(ID_OF_PROTOTYPE)).resolves.toEqual([VARIANT]);
    expect(listVariants).toHaveBeenCalledWith(ID_OF_PROTOTYPE);
  });

  it("loads creation requirements through their independent command", async () => {
    const getRequirements = vi
      .spyOn(commands, "getRequirementsForVariantCreation")
      .mockResolvedValue({ data: CREATION_REQUIREMENTS, status: "ok" });

    await expect(apiOfVariant.getCreationRequirements(ID_OF_PROTOTYPE)).resolves.toEqual(
      CREATION_REQUIREMENTS,
    );
    expect(getRequirements).toHaveBeenCalledWith(ID_OF_PROTOTYPE);
  });

  it("loads the read-only Prototype configuration separately from creation requirements", async () => {
    const invokePrototypeConfiguration = vi.mocked(invoke);
    invokePrototypeConfiguration.mockResolvedValue(PROTOTYPE_CONFIGURATION);

    await expect(apiOfVariant.getPrototypeConfiguration(ID_OF_PROTOTYPE)).resolves.toEqual(
      PROTOTYPE_CONFIGURATION,
    );
    expect(invokePrototypeConfiguration).toHaveBeenCalledWith("get_configuration_of_prototype", {
      idOfPrototype: ID_OF_PROTOTYPE,
    });
  });

  it("preserves structured Tauri errors from the Prototype configuration read", async () => {
    vi.mocked(invoke).mockRejectedValue({
      code: ERROR_CODES_OF_VARIANT.inspectionOfPrototypeNotFound,
      field: null,
      message: "Prototype inspection was not found.",
    });

    await expect(apiOfVariant.getPrototypeConfiguration(ID_OF_PROTOTYPE)).rejects.toMatchObject({
      code: ERROR_CODES_OF_VARIANT.inspectionOfPrototypeNotFound,
      field: null,
      message: "Prototype inspection was not found.",
    });
  });

  it("loads automatic materialization counts and diagnostics separately", async () => {
    const getMaterialization = vi
      .spyOn(commands, "getAutomaticVariantMaterializationOfPrototype")
      .mockResolvedValue({ data: AUTOMATIC_MATERIALIZATION, status: "ok" });

    await expect(apiOfVariant.getAutomaticMaterialization(ID_OF_PROTOTYPE)).resolves.toEqual(
      AUTOMATIC_MATERIALIZATION,
    );
    expect(getMaterialization).toHaveBeenCalledWith(ID_OF_PROTOTYPE);
  });

  it("treats the activation command result as null, not as a refreshed Variant list", async () => {
    const updateActivation = vi
      .spyOn(commands, "updateActivationOfVariants")
      .mockResolvedValue({ data: null, status: "ok" });
    const request = {
      idOfPrototype: ID_OF_PROTOTYPE,
      updates: [{ idOfVariant: VARIANT.id, isActive: false }],
    };

    await expect(apiOfVariant.updateActivation(request)).resolves.toBeNull();
    expect(updateActivation).toHaveBeenCalledWith(request);
  });
});

describe("Variant resource error classification", () => {
  it("recognizes Prototype identifier, inspection, and Variant not-found errors", () => {
    expect(
      isNotFoundErrorOfVariant(
        createErrorFromVariantApi(ERROR_CODES_OF_VARIANT.invalidIdOfPrototype),
      ),
    ).toBe(true);
    expect(
      isNotFoundErrorOfVariant(
        createErrorFromVariantApi(ERROR_CODES_OF_VARIANT.inspectionOfPrototypeNotFound),
      ),
    ).toBe(true);
    expect(
      isNotFoundErrorOfVariant(createErrorFromVariantApi(ERROR_CODES_OF_VARIANT.variantNotFound)),
    ).toBe(true);
  });

  it("does not classify validation errors as not-found", () => {
    expect(
      isNotFoundErrorOfVariant(createErrorFromVariantApi(ERROR_CODES_OF_VARIANT.nameIsDuplicate)),
    ).toBe(false);
  });
});
