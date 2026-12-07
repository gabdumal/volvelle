import type {
  CommandErrorOfVariant,
  DtoOfVariantCatalogue_Serialize,
  DtoOfVariantCreation_Serialize,
  DtoOfVariant_Serialize,
  InspectionOfPrototype_Serialize,
  OptionSelection,
  RequestToCreateVariant,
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
 * The Adugo source used by this mock has one End Rules category with two choices and no named
 * rulesets. The alternative configuration is valid but has no matching Origin Definition.
 */
const ID_OF_DEFAULT_VARIANT = "00000000-0000-4000-8000-000000000001";
const ID_OF_OPTION_CATEGORY_END_RULES = "mock-option-category-end-rules";
const ID_OF_OPTION_ITEM_CAPTURE_ALL = "mock-option-item-capture-all-dogs";
const ID_OF_OPTION_ITEM_CAPTURE_FIVE = "mock-option-item-capture-five-dogs";
const ID_OF_ORIGIN_DEFINITION_DEFAULT_GAME = "mock-origin-definition-default-game";
const LENGTH_OF_EMPTY_COLLECTION = 0;
const COUNT_OF_PLAYERS = 2;
const INDEX_OF_FIRST_DECLARATION = 0;
const INDEX_OF_SECOND_DECLARATION = 1;
const PRIORITY_OF_DEFAULT_OPTION = 10;
const INITIAL_MOCK_VARIANT_SEQUENCE = 1;
const INCREMENT_OF_VARIANT_SEQUENCE = 1;
const COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS = 1;

let nextMockVariantId = INITIAL_MOCK_VARIANT_SEQUENCE;

const createMockInspection = (idOfPrototype: string): InspectionOfPrototype_Serialize => ({
  categoriesOfOptions: [
    {
      declarationOrder: INDEX_OF_FIRST_DECLARATION,
      heading: "End Rules",
      id: ID_OF_OPTION_CATEGORY_END_RULES,
      idOfPrototype,
      items: [
        {
          arguments: [],
          declarationOrder: INDEX_OF_FIRST_DECLARATION,
          description: "Win by capturing all opposing dogs.",
          headingsOfMenu: ["Capture all the dogs"],
          id: ID_OF_OPTION_ITEM_CAPTURE_ALL,
          priority: PRIORITY_OF_DEFAULT_OPTION,
          selection: "End Rules: Capture all the dogs",
        },
        {
          arguments: [],
          declarationOrder: INDEX_OF_SECOND_DECLARATION,
          description: "Win by capturing at least five opposing dogs.",
          headingsOfMenu: ["Capture at least five dogs"],
          id: ID_OF_OPTION_ITEM_CAPTURE_FIVE,
          priority: LENGTH_OF_EMPTY_COLLECTION,
          selection: "End Rules: Capture at least five dogs",
        },
      ],
      tag: "End Rules",
      tagsOfArguments: [],
    },
  ],
  defaultOptionsInEffect: ["End Rules: Capture all the dogs"],
  metadataOfGame: { countOfBoardSites: null, countOfPlayers: COUNT_OF_PLAYERS, name: "Adugo" },
  originDefinitions: [
    {
      categories: [
        {
          idOfBaseOptionItem: ID_OF_OPTION_ITEM_CAPTURE_ALL,
          idOfOptionCategory: ID_OF_OPTION_CATEGORY_END_RULES,
          idsOfAllowedOptionItems: [ID_OF_OPTION_ITEM_CAPTURE_ALL],
          selectionMode: "fixed",
        },
      ],
      declarationOrder: INDEX_OF_FIRST_DECLARATION,
      displayName: "Default Game",
      id: ID_OF_ORIGIN_DEFINITION_DEFAULT_GAME,
      idOfPrototype,
      kind: "defaultGame",
      priority: LENGTH_OF_EMPTY_COLLECTION,
    },
  ],
});

const optionSelection = (idOfOptionItem: string): OptionSelection => ({
  idOfOptionCategory: ID_OF_OPTION_CATEGORY_END_RULES,
  idOfOptionItem,
});

const createMockCatalogue = (idOfPrototype: string): DtoOfVariantCatalogue_Serialize => {
  const inspection = createMockInspection(idOfPrototype);
  const defaultOrigin = {
    displayName: "Default Game",
    idOfOriginDefinition: ID_OF_ORIGIN_DEFINITION_DEFAULT_GAME,
    kind: "defaultGame" as const,
  };

  return {
    countOfAutomaticBaseConfigurations: COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS,
    countOfFailedAutomaticBaseConfigurations: LENGTH_OF_EMPTY_COLLECTION,
    countOfSuccessfulAutomaticBaseConfigurations: COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS,
    diagnostics: [],
    idOfPrototype,
    inspection,
    variants: [
      {
        fingerprint: "mock:adugo-default-configuration",
        id: ID_OF_DEFAULT_VARIANT,
        idOfPrototype,
        isActive: true,
        metadataOfGame: { ...inspection.metadataOfGame },
        name: null,
        notes: "",
        optionSelections: [optionSelection(ID_OF_OPTION_ITEM_CAPTURE_ALL)],
        optionsInEffect: ["End Rules: Capture all the dogs"],
        origins: [defaultOrigin],
      },
    ],
  };
};

const cloneVariant = (variant: DtoOfVariant_Serialize): DtoOfVariant_Serialize => ({
  ...variant,
  metadataOfGame: { ...variant.metadataOfGame },
  optionSelections: variant.optionSelections.map((selection) => ({ ...selection })),
  optionsInEffect: [...variant.optionsInEffect],
  origins: variant.origins.map((origin) => ({ ...origin })),
});

const cloneInspection = (
  inspection: InspectionOfPrototype_Serialize,
): InspectionOfPrototype_Serialize => ({
  ...inspection,
  categoriesOfOptions: inspection.categoriesOfOptions.map((category) => ({
    ...category,
    items: category.items.map((item) => ({
      ...item,
      arguments: item.arguments.map((argument) => ({ ...argument })),
      headingsOfMenu: [...item.headingsOfMenu],
    })),
    tagsOfArguments: [...category.tagsOfArguments],
  })),
  defaultOptionsInEffect: [...inspection.defaultOptionsInEffect],
  metadataOfGame: { ...inspection.metadataOfGame },
  originDefinitions: inspection.originDefinitions.map((origin) => ({
    ...origin,
    categories: origin.categories.map((category) => ({
      ...category,
      idsOfAllowedOptionItems: [...category.idsOfAllowedOptionItems],
    })),
  })),
});

const cloneCatalogue = (
  catalogue: DtoOfVariantCatalogue_Serialize,
): DtoOfVariantCatalogue_Serialize => ({
  ...catalogue,
  diagnostics: catalogue.diagnostics.map((diagnostic) => ({
    ...diagnostic,
    optionsOfRequest: [...diagnostic.optionsOfRequest],
    origins: diagnostic.origins.map((origin) => ({ ...origin })),
  })),
  inspection: cloneInspection(catalogue.inspection),
  variants: catalogue.variants.map(cloneVariant),
});

const CATALOGUES_BY_PROTOTYPE = new Map<string, DtoOfVariantCatalogue_Serialize>();

const catalogueOfPrototype = (idOfPrototype: string): DtoOfVariantCatalogue_Serialize => {
  const existingCatalogue = CATALOGUES_BY_PROTOTYPE.get(idOfPrototype);

  if (typeof existingCatalogue !== "undefined") {
    return existingCatalogue;
  }

  const catalogue = createMockCatalogue(idOfPrototype);
  CATALOGUES_BY_PROTOTYPE.set(idOfPrototype, catalogue);
  return catalogue;
};

const commandErrorOfMock = (
  code: string,
  message: string,
  field: CommandErrorOfVariant["field"] = null,
): CommandErrorOfVariant => ({ code, field, message });

const errorOfMock = (
  code: string,
  message: string,
  field: CommandErrorOfVariant["field"] = null,
): ResultOfMock<never> => ({
  error: commandErrorOfMock(code, message, field),
  status: "error",
});

const keyOfSelections = (selections: readonly OptionSelection[]): string =>
  selections
    .map((selection) => `${selection.idOfOptionCategory}:${selection.idOfOptionItem}`)
    .sort()
    .join("|");

const keyOfName = (name: string | null): string | null =>
  name?.normalize("NFC").toLocaleLowerCase("en") ?? null;

const hasDuplicateName = (
  variants: readonly DtoOfVariant_Serialize[],
  name: string | null,
  idOfVariantToExclude?: string,
): boolean => {
  const keyOfNewName = keyOfName(name);

  return (
    keyOfNewName !== null &&
    variants.some(
      (variant) => variant.id !== idOfVariantToExclude && keyOfName(variant.name) === keyOfNewName,
    )
  );
};

const normalizeOptionSelections = (
  inspection: InspectionOfPrototype_Serialize,
  selections: readonly OptionSelection[],
): OptionSelection[] | null => {
  if (selections.length !== inspection.categoriesOfOptions.length) {
    return null;
  }

  const selectionsByCategory = new Map<string, string>();
  for (const selection of selections) {
    if (selectionsByCategory.has(selection.idOfOptionCategory)) {
      return null;
    }

    selectionsByCategory.set(selection.idOfOptionCategory, selection.idOfOptionItem);
  }

  const normalized: OptionSelection[] = [];
  for (const category of inspection.categoriesOfOptions) {
    const idOfOptionItem = selectionsByCategory.get(category.id);
    if (
      typeof idOfOptionItem === "undefined" ||
      !category.items.some((item) => item.id === idOfOptionItem)
    ) {
      return null;
    }

    normalized.push({ idOfOptionCategory: category.id, idOfOptionItem });
  }

  return normalized;
};

const matchingOriginsOfVariant = (
  inspection: InspectionOfPrototype_Serialize,
  selections: readonly OptionSelection[],
): DtoOfVariant_Serialize["origins"] => {
  const selectionsByCategory = new Map(
    selections.map((selection) => [selection.idOfOptionCategory, selection.idOfOptionItem]),
  );

  return inspection.originDefinitions
    .filter((originDefinition) =>
      originDefinition.categories.every((category) => {
        const idOfSelectedItem = selectionsByCategory.get(category.idOfOptionCategory);
        return (
          typeof idOfSelectedItem !== "undefined" &&
          category.idsOfAllowedOptionItems.includes(idOfSelectedItem)
        );
      }),
    )
    .map((originDefinition) => ({
      displayName: originDefinition.displayName,
      idOfOriginDefinition: originDefinition.id,
      kind: originDefinition.kind,
    }));
};

const validateCreationAnnotations = (
  request: RequestToCreateVariant,
): CommandErrorOfVariant | null => {
  const name = request.name?.trim() ?? "";

  if (name.length > LENGTH_OF_EMPTY_COLLECTION) {
    if (countGraphemes(name) > RULES_OF_VARIANT.name.maxGraphemes) {
      return commandErrorOfMock(
        ERROR_CODES_OF_VARIANT.nameIsTooLong,
        `Names cannot exceed ${RULES_OF_VARIANT.name.maxGraphemes} graphemes.`,
        "name",
      );
    }
  } else if (typeof request.name === "string") {
    return commandErrorOfMock(
      ERROR_CODES_OF_VARIANT.nameIsRequired,
      "A Variant name cannot be blank.",
      "name",
    );
  }

  if (countGraphemes(request.notes) > RULES_OF_VARIANT.notes.maxGraphemes) {
    return commandErrorOfMock(
      ERROR_CODES_OF_VARIANT.notesAreTooLong,
      `Notes cannot exceed ${RULES_OF_VARIANT.notes.maxGraphemes} graphemes.`,
      "notes",
    );
  }

  return null;
};

const getMockCatalogueOfVariant = (idOfPrototype: string): DtoOfVariantCatalogue_Serialize =>
  cloneCatalogue(catalogueOfPrototype(idOfPrototype));

const createMockVariant = (
  request: RequestToCreateVariant,
): ResultOfMock<DtoOfVariantCreation_Serialize> => {
  const catalogue = CATALOGUES_BY_PROTOTYPE.get(request.idOfPrototype);

  if (typeof catalogue === "undefined") {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.catalogueOfVariantsNotFound,
      "The variant catalogue could not be found.",
    );
  }

  const normalizedSelections = normalizeOptionSelections(
    catalogue.inspection,
    request.optionSelections,
  );
  if (normalizedSelections === null) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.invalidOptionConfiguration,
      "Select exactly one valid Option Item from every Option Category.",
    );
  }

  const keyOfRequestedSelections = keyOfSelections(normalizedSelections);
  const existingVariant = catalogue.variants.find(
    (variant) => keyOfSelections(variant.optionSelections) === keyOfRequestedSelections,
  );

  if (typeof existingVariant !== "undefined") {
    // Reconcile every matching Origin without changing annotations or activation.
    existingVariant.origins = matchingOriginsOfVariant(catalogue.inspection, normalizedSelections);
    return {
      data: { alreadyExisted: true, variant: cloneVariant(existingVariant) },
      status: "ok",
    };
  }

  const annotationError = validateCreationAnnotations(request);
  if (annotationError !== null) {
    return { error: annotationError, status: "error" };
  }

  const trimmedName = request.name?.trim() ?? "";
  const name = trimmedName.length > LENGTH_OF_EMPTY_COLLECTION ? trimmedName : null;
  if (hasDuplicateName(catalogue.variants, name)) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.nameIsDuplicate,
      "Another variant in this prototype already uses that name.",
      "name",
    );
  }

  const itemsById = new Map(
    catalogue.inspection.categoriesOfOptions.flatMap((category) =>
      category.items.map((item) => [item.id, item] as const),
    ),
  );
  const optionsInEffect = normalizedSelections.map(
    (selection) => itemsById.get(selection.idOfOptionItem)?.selection ?? "",
  );
  const variant: DtoOfVariant_Serialize = {
    fingerprint: `mock:${keyOfSelections(normalizedSelections)}`,
    id: `mock-variant-${nextMockVariantId}`,
    idOfPrototype: request.idOfPrototype,
    isActive: request.isActive,
    metadataOfGame: { ...catalogue.inspection.metadataOfGame },
    name,
    notes: request.notes,
    optionSelections: normalizedSelections,
    optionsInEffect,
    origins: matchingOriginsOfVariant(catalogue.inspection, normalizedSelections),
  };
  nextMockVariantId += INCREMENT_OF_VARIANT_SEQUENCE;
  catalogue.variants.push(variant);

  return {
    data: { alreadyExisted: false, variant: cloneVariant(variant) },
    status: "ok",
  };
};

const updateMockActivationOfVariant = (
  request: RequestToUpdateActivationOfVariants,
): ResultOfMock<DtoOfVariantCatalogue_Serialize> => {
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
): ResultOfMock<DtoOfVariant_Serialize> => {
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

  if (hasDuplicateName(catalogue.variants, name, variant.id)) {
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
  nextMockVariantId = INITIAL_MOCK_VARIANT_SEQUENCE;
};

export {
  createMockVariant,
  getMockCatalogueOfVariant,
  resetMockVariantCatalogues,
  updateMockActivationOfVariant,
  updateMockAnnotationsOfVariant,
};
