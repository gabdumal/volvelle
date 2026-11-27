import type {
  CommandErrorOfVariant,
  DtoOfVariant,
  DtoOfVariantCatalogue,
  UpdateRequestOfVariantActivation,
  UpdateRequestOfVariantAnnotations,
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
const EMPTY_COLLECTION_LENGTH = 0;
const INDEX_OF_DEFAULT_COMBINATION = 0;
const INDEX_OF_ALTERNATIVE_COMBINATION = 1;
const MOCK_VARIANT_COUNT = 2;
const PLAYER_COUNT = 2;

const createMockCatalogue = (idOfPrototype: string): DtoOfVariantCatalogue => ({
  candidateCount: MOCK_VARIANT_COUNT,
  diagnostics: [],
  failedCandidateCount: EMPTY_COLLECTION_LENGTH,
  idOfPrototype,
  successfulCandidateCount: MOCK_VARIANT_COUNT,
  variants: [
    {
      effectiveOptions: ["End Rules: Capture all the dogs"],
      fingerprint: "mock:adugo-default-configuration",
      gameMetadata: { boardSiteCount: null, name: "Adugo", playerCount: PLAYER_COUNT },
      id: ID_OF_DEFAULT_VARIANT,
      idOfPrototype,
      isActive: true,
      name: null,
      notes: "",
      origins: [
        { kind: "defaultGame" },
        { combinationIndex: INDEX_OF_DEFAULT_COMBINATION, kind: "cartesianCombination" },
      ],
      primaryOrigin: { kind: "defaultGame" },
    },
    {
      effectiveOptions: ["End Rules: Capture at least five dogs"],
      fingerprint: "mock:adugo-alternative-end-rules",
      gameMetadata: { boardSiteCount: null, name: "Adugo", playerCount: PLAYER_COUNT },
      id: ID_OF_ALTERNATIVE_VARIANT,
      idOfPrototype,
      isActive: false,
      name: null,
      notes: "",
      origins: [
        { combinationIndex: INDEX_OF_ALTERNATIVE_COMBINATION, kind: "cartesianCombination" },
      ],
      primaryOrigin: {
        combinationIndex: INDEX_OF_ALTERNATIVE_COMBINATION,
        kind: "cartesianCombination",
      },
    },
  ],
});

const cloneVariant = (variant: DtoOfVariant): DtoOfVariant => ({
  ...variant,
  effectiveOptions: [...variant.effectiveOptions],
  gameMetadata: { ...variant.gameMetadata },
  origins: variant.origins.map((origin) => ({ ...origin })),
  primaryOrigin: { ...variant.primaryOrigin },
});

const cloneCatalogue = (catalogue: DtoOfVariantCatalogue): DtoOfVariantCatalogue => ({
  ...catalogue,
  diagnostics: catalogue.diagnostics.map((diagnostic) => ({
    ...diagnostic,
    origins: diagnostic.origins.map((origin) => ({ ...origin })),
    requestedOptions: [...diagnostic.requestedOptions],
  })),
  variants: catalogue.variants.map(cloneVariant),
});

const CATALOGUES_BY_PROTOTYPE = new Map<string, DtoOfVariantCatalogue>();

const catalogueOfPrototype = (idOfPrototype: string): DtoOfVariantCatalogue => {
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

const getMockCatalogueOfVariant = (idOfPrototype: string): DtoOfVariantCatalogue =>
  cloneCatalogue(catalogueOfPrototype(idOfPrototype));

const updateMockActivationOfVariant = (
  request: UpdateRequestOfVariantActivation,
): ResultOfMock<DtoOfVariantCatalogue> => {
  const catalogue = CATALOGUES_BY_PROTOTYPE.get(request.idOfPrototype);

  if (typeof catalogue === "undefined") {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.catalogueWasNotFound,
      "The variant catalogue could not be found.",
    );
  }

  const variantIds = new Set(catalogue.variants.map((variant) => variant.id));
  const updatesAreValid = request.updates.every((update) => variantIds.has(update.idOfVariant));

  if (!updatesAreValid) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.activationUpdateIsInvalid,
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
  request: UpdateRequestOfVariantAnnotations,
): ResultOfMock<DtoOfVariant> => {
  const catalogue = CATALOGUES_BY_PROTOTYPE.get(request.idOfPrototype);

  if (typeof catalogue === "undefined") {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.variantWasNotFound,
      "The variant could not be found.",
    );
  }

  const variant = catalogue.variants.find((candidate) => candidate.id === request.idOfVariant);

  if (typeof variant === "undefined") {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.variantWasNotFound,
      "The variant could not be found.",
    );
  }

  const trimmedName = request.name?.trim() ?? "";
  const name = trimmedName.length > EMPTY_COLLECTION_LENGTH ? trimmedName : null;

  if (name !== null && countGraphemes(name) > RULES_OF_VARIANT.name.maxGraphemes) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.nameIsTooLong,
      `Names cannot exceed ${RULES_OF_VARIANT.name.maxGraphemes} characters.`,
      "name",
    );
  }

  if (countGraphemes(request.notes) > RULES_OF_VARIANT.notes.maxGraphemes) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.notesAreTooLong,
      `Notes cannot exceed ${RULES_OF_VARIANT.notes.maxGraphemes} characters.`,
      "notes",
    );
  }

  const normalizedNameKey = name?.normalize("NFC").toLocaleLowerCase("en") ?? null;
  const isNameAlreadyUsed = catalogue.variants.some(
    (candidate) =>
      candidate.id !== variant.id &&
      normalizedNameKey !== null &&
      candidate.name?.normalize("NFC").toLocaleLowerCase("en") === normalizedNameKey,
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
