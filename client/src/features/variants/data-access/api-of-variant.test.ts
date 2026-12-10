import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  ErrorFromVariantApi,
  apiOfVariant,
  isNotFoundErrorOfVariant,
} from "@/features/variants/data-access/api-of-variant";
import {
  PROTOTYPE_CONFIGURATION,
  VARIANT,
  VARIANT_CREATION_REQUIREMENTS,
} from "@/features/variants/development/fixtures-of-variant";
import { ERROR_CODES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/errors";
import {
  type RequestToCreateVariant_Deserialize,
  type ResponseOfVariantCreation_Serialize,
  commands,
} from "@/shared/api/generated/variants/commands";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";

const ID_OF_PROTOTYPE = VARIANT.idOfPrototype;

const REQUEST_TO_CREATE_VARIANT: RequestToCreateVariant_Deserialize = {
  idOfPrototype: ID_OF_PROTOTYPE,
  isActive: true,
  name: "Configured variant",
  notes: "Designer notes",
  optionSelections: VARIANT.optionSelections,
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
        .spyOn(commands, "createVariantInPrototype")
        .mockResolvedValue({ data: result, status: "ok" });

      await expect(apiOfVariant.create(REQUEST_TO_CREATE_VARIANT)).resolves.toEqual(result);
      expect(createVariant).toHaveBeenCalledWith(REQUEST_TO_CREATE_VARIANT);
    },
  );

  it("loads the variant list without a composite inspection payload", async () => {
    const listVariants = vi
      .spyOn(commands, "listVariantsInPrototype")
      .mockResolvedValue({ data: [VARIANT], status: "ok" });

    await expect(apiOfVariant.list(ID_OF_PROTOTYPE)).resolves.toEqual([VARIANT]);
    expect(listVariants).toHaveBeenCalledWith(ID_OF_PROTOTYPE);
  });

  it("loads creation requirements through their independent command", async () => {
    const getRequirements = vi
      .spyOn(commands, "getRequirementsForVariantCreation")
      .mockResolvedValue({ data: VARIANT_CREATION_REQUIREMENTS, status: "ok" });

    await expect(apiOfVariant.getCreationRequirements(ID_OF_PROTOTYPE)).resolves.toEqual(
      VARIANT_CREATION_REQUIREMENTS,
    );
    expect(getRequirements).toHaveBeenCalledWith(ID_OF_PROTOTYPE);
  });

  it("loads the read-only prototype configuration through its generated command", async () => {
    const getConfiguration = vi
      .spyOn(commands, "getConfigurationOfPrototype")
      .mockResolvedValue({ data: PROTOTYPE_CONFIGURATION, status: "ok" });

    await expect(apiOfVariant.getPrototypeConfiguration(ID_OF_PROTOTYPE)).resolves.toEqual(
      PROTOTYPE_CONFIGURATION,
    );
    expect(getConfiguration).toHaveBeenCalledWith(ID_OF_PROTOTYPE);
  });

  it("preserves structured Tauri errors from the prototype configuration read", async () => {
    vi.spyOn(commands, "getConfigurationOfPrototype").mockResolvedValue({
      error: {
        code: ERROR_CODES_OF_PROTOTYPE.prototypeNotFound,
        field: null,
        message: "The prototype was not found.",
      },
      status: "error",
    });

    await expect(apiOfVariant.getPrototypeConfiguration(ID_OF_PROTOTYPE)).rejects.toMatchObject({
      code: ERROR_CODES_OF_PROTOTYPE.prototypeNotFound,
      field: null,
      message: "The prototype was not found.",
    });
  });

  it("treats the activation command result as null, not as a refreshed variant list", async () => {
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
  it("recognizes prototype and variant not-found errors", () => {
    expect(
      isNotFoundErrorOfVariant(
        createErrorFromVariantApi(ERROR_CODES_OF_VARIANT.invalidIdOfPrototype),
      ),
    ).toBe(true);
    expect(
      isNotFoundErrorOfVariant(
        createErrorFromVariantApi(ERROR_CODES_OF_PROTOTYPE.prototypeNotFound),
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
