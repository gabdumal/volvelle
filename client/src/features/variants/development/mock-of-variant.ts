import type {
  CommandErrorOfVariant,
  DtoOfCatalogueOfVariants,
  DtoOfVariant,
  RequestToUpdateActivationOfVariants,
  RequestToUpdateAnnotationsOfVariant,
} from "@/shared/api/generated/variants/commands";

import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { countGraphemes } from "@/shared/lib/strings";

type ResultOfMock<TData> =
  | { data: TData; status: "ok" }
  | { error: CommandErrorOfVariant; status: "error" };

/*
 * Development fixture based on the supplied Adugo.lud description. That source has one End Rules
 * option category with two choices, marks "Capture all the dogs" as the default, and declares no
 * named rulesets. Keep this fixture limited to those two real candidate configurations.
 */
const ID_OF_DEFAULT_VARIANT = "00000000-0000-4000-8000-000000000001";
const ID_OF_ALTERNATIVE_VARIANT = "00000000-0000-4000-8000-000000000002";
const LENGTH_OF_EMPTY_COLLECTION = 0;
const INDEX_OF_DEFAULT_COMBINATION = 0;
const INDEX_OF_ALTERNATIVE_COMBINATION = 1;
const COUNT_OF_MOCK_VARIANTS = 2;
const COUNT_OF_PLAYERS = 2;

const createMockCatalogue = (idOfPrototype: string): DtoOfCatalogueOfVariants => ({
  countOfCandidates: COUNT_OF_MOCK_VARIANTS,
  countOfFailedCandidates: LENGTH_OF_EMPTY_COLLECTION,
  countOfSuccessfulCandidates: COUNT_OF_MOCK_VARIANTS,
  diagnostics: [],
  idOfPrototype,
  variants: [
    {
      fingerprint: "mock:adugo-default-configuration",
      id: ID_OF_DEFAULT_VARIANT,
      idOfPrototype,
      isActive: true,
      metadataOfGame: { countOfBoardSites: null, countOfPlayers: COUNT_OF_PLAYERS, name: "Adugo" },
      name: null,
      notes: "",
      optionsInEffect: ["End Rules: Capture all the dogs"],
      origins: [
        { kind: "defaultGame" },
        { indexOfCombination: INDEX_OF_DEFAULT_COMBINATION, kind: "cartesianCombination" },
      ],
      primaryOrigin: { kind: "defaultGame" },
    },
    {
      fingerprint: "mock:adugo-alternative-end-rules",
      id: ID_OF_ALTERNATIVE_VARIANT,
      idOfPrototype,
      isActive: false,
      metadataOfGame: { countOfBoardSites: null, countOfPlayers: COUNT_OF_PLAYERS, name: "Adugo" },
      name: null,
      notes: "",
      optionsInEffect: ["End Rules: Capture at least five dogs"],
      origins: [
        { indexOfCombination: INDEX_OF_ALTERNATIVE_COMBINATION, kind: "cartesianCombination" },
      ],
      primaryOrigin: {
        indexOfCombination: INDEX_OF_ALTERNATIVE_COMBINATION,
        kind: "cartesianCombination",
      },
    },
  ],
});

const cloneVariant = (variant: DtoOfVariant): DtoOfVariant => ({
  ...variant,
  metadataOfGame: { ...variant.metadataOfGame },
  optionsInEffect: [...variant.optionsInEffect],
  origins: variant.origins.map((origin) => ({ ...origin })),
  primaryOrigin: { ...variant.primaryOrigin },
});

const cloneCatalogue = (catalogue: DtoOfCatalogueOfVariants): DtoOfCatalogueOfVariants => ({
  ...catalogue,
  diagnostics: catalogue.diagnostics.map((diagnostic) => ({
    ...diagnostic,
    optionsOfRequest: [...diagnostic.optionsOfRequest],
    origins: diagnostic.origins.map((origin) => ({ ...origin })),
  })),
  variants: catalogue.variants.map(cloneVariant),
});

const CATALOGUES_BY_PROTOTYPE = new Map<string, DtoOfCatalogueOfVariants>();

const catalogueOfPrototype = (idOfPrototype: string): DtoOfCatalogueOfVariants => {
  const existingCatalogue = CATALOGUES_BY_PROTOTYPE.get(idOfPrototype);

  if (typeof existingCatalogue !== "undefined") {
    return existingCatalogue;
  }

  const catalogue = createMockCatalogue(idOfPrototype);
  CATALOGUES_BY_PROTOTYPE.set(idOfPrototype, catalogue);
  return catalogue;
};

const errorOfMock = (
  code: string,
  message: string,
  field: CommandErrorOfVariant["field"] = null,
): ResultOfMock<never> => ({
  error: { code, field, message },
  status: "error",
});

const getMockCatalogueOfVariant = (idOfPrototype: string): DtoOfCatalogueOfVariants =>
  cloneCatalogue(catalogueOfPrototype(idOfPrototype));

const updateMockActivationOfVariant = (
  request: RequestToUpdateActivationOfVariants,
): ResultOfMock<DtoOfCatalogueOfVariants> => {
  const catalogue = CATALOGUES_BY_PROTOTYPE.get(request.idOfPrototype);

  if (typeof catalogue === "undefined") {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.catalogueOfVariantsNotFound,
      "The variant catalogue could not be found.",
    );
  }

  const idsOfVariants = new Set(catalogue.variants.map((variant) => variant.id));
  const updatesAreValid = request.updates.every((update) => idsOfVariants.has(update.idOfVariant));

  if (!updatesAreValid) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.invalidUpdateOfActivation,
      "One or more variants do not belong to this prototype.",
    );
  }

  for (const update of request.updates) {
    const variant = catalogue.variants.find((candidate) => candidate.id === update.idOfVariant);

    if (typeof variant !== "undefined") {
      variant.isActive = update.isActive;
    }
  }

  return { data: cloneCatalogue(catalogue), status: "ok" };
};

const updateMockAnnotationsOfVariant = (
  request: RequestToUpdateAnnotationsOfVariant,
): ResultOfMock<DtoOfVariant> => {
  const catalogue = CATALOGUES_BY_PROTOTYPE.get(request.idOfPrototype);

  if (typeof catalogue === "undefined") {
    return errorOfMock(ERROR_CODES_OF_VARIANT.variantNotFound, "The variant could not be found.");
  }

  const variant = catalogue.variants.find((candidate) => candidate.id === request.idOfVariant);

  if (typeof variant === "undefined") {
    return errorOfMock(ERROR_CODES_OF_VARIANT.variantNotFound, "The variant could not be found.");
  }

  const trimmedName = request.name?.trim() ?? "";
  const name = trimmedName.length > LENGTH_OF_EMPTY_COLLECTION ? trimmedName : null;

  if (name !== null && countGraphemes(name) > RULES_OF_VARIANT.name.maxGraphemes) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.nameIsTooLong,
      `Names cannot exceed ${RULES_OF_VARIANT.name.maxGraphemes} graphemes.`,
      "name",
    );
  }

  if (countGraphemes(request.notes) > RULES_OF_VARIANT.notes.maxGraphemes) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.notesAreTooLong,
      `Notes cannot exceed ${RULES_OF_VARIANT.notes.maxGraphemes} graphemes.`,
      "notes",
    );
  }

  const keyOfNormalizedName = name?.normalize("NFC").toLocaleLowerCase("en") ?? null;
  const isNameAlreadyUsed = catalogue.variants.some(
    (candidate) =>
      candidate.id !== variant.id &&
      keyOfNormalizedName !== null &&
      candidate.name?.normalize("NFC").toLocaleLowerCase("en") === keyOfNormalizedName,
  );

  if (isNameAlreadyUsed) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.nameIsDuplicate,
      "Another variant in this prototype already uses that name.",
      "name",
    );
  }

  variant.name = name;
  variant.notes = request.notes;
  return { data: cloneVariant(variant), status: "ok" };
};

const resetMockVariantCatalogues = (): void => {
  CATALOGUES_BY_PROTOTYPE.clear();
};

export {
  getMockCatalogueOfVariant,
  resetMockVariantCatalogues,
  updateMockActivationOfVariant,
  updateMockAnnotationsOfVariant,
};
