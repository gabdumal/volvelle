import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  ErrorFromVariantApi,
  apiOfVariant,
  isNotFoundErrorOfVariant,
} from "@/features/variants/data-access/api-of-variant";
import {
  type DtoOfVariantCreation_Serialize,
  type DtoOfVariant_Serialize,
  type RequestToCreateVariant,
  commands,
} from "@/shared/api/generated/variants/commands";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";

const ID_OF_PROTOTYPE = "prototype-id";
const ID_OF_OPTION_CATEGORY = "category-board-size";
const ID_OF_OPTION_ITEM = "item-9x9";

const REQUEST_TO_CREATE_VARIANT: RequestToCreateVariant = {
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

const VARIANT: DtoOfVariant_Serialize = {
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

const createResult = (alreadyExisted: boolean): DtoOfVariantCreation_Serialize => ({
  alreadyExisted,
  variant: VARIANT,
});

afterEach(() => {
  vi.restoreAllMocks();
});

const createErrorFromVariantApi = (code: string): ErrorFromVariantApi =>
  new ErrorFromVariantApi({ code, field: null, message: "Variant request failed." });

describe("Variant creation API", () => {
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
});

describe("Variant resource error classification", () => {
  it("recognizes catalogue and variant not-found errors", () => {
    expect(
      isNotFoundErrorOfVariant(
        createErrorFromVariantApi(ERROR_CODES_OF_VARIANT.catalogueOfVariantsNotFound),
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
