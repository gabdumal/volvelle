import type { ResponseOfPrototypeConfiguration } from "@/features/variants/model/prototype-configuration";
import type {
  CommandErrorOfVariant,
  DiagnosticOfAutomaticVariantMaterialization_Serialize,
  KindOfOriginDefinition,
  OptionCategoryOfPrototype_Serialize,
  OptionSelection,
  RequestToCreateVariant_Deserialize as RequestToCreateVariantDeserialize,
  RequestToUpdateVariantActivations,
  RequestToUpdateVariantAnnotations_Deserialize,
  ResponseOfAutomaticVariantMaterialization_Serialize,
  ResponseOfVariantCreationRequirements_Serialize,
  ResponseOfVariantCreation_Serialize,
  ResponseOfVariantUpdate_Serialize,
  VariantInPrototypeList_Serialize,
} from "@/shared/api/generated/variants/commands";

import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { countGraphemes } from "@/shared/lib/strings";

type RequestToUpdateVariantAnnotationsDeserialize = RequestToUpdateVariantAnnotations_Deserialize;

type ResultOfMock<TData> =
  | { data: TData; status: "ok" }
  | { error: CommandErrorOfVariant; status: "error" };

interface RuleOfOriginCategory {
  idOfBaseOptionItem: string;
  idOfOptionCategory: string;
  idsOfAllowedOptionItems: string[];
  selectionMode: "fixed" | "variation";
}

interface RuleOfOrigin {
  categories: RuleOfOriginCategory[];
  declarationOrder: number;
  displayName: string;
  id: string;
  kind: KindOfOriginDefinition;
  priority: number;
}

interface StateOfMockPrototype {
  automaticMaterialization: ResponseOfAutomaticVariantMaterialization_Serialize;
  creationRequirements: ResponseOfVariantCreationRequirements_Serialize;
  origins: RuleOfOrigin[];
  prototypeConfiguration: ResponseOfPrototypeConfiguration;
  variants: VariantInPrototypeList_Serialize[];
}

const ID_OF_DEFAULT_VARIANT = "00000000-0000-4000-8000-000000000001";
const ID_OF_OPTION_CATEGORY_END_RULES = "mock-option-category-end-rules";
const ID_OF_OPTION_ITEM_CAPTURE_ALL = "mock-option-item-capture-all-dogs";
const ID_OF_OPTION_ITEM_CAPTURE_FIVE = "mock-option-item-capture-five-dogs";
const ID_OF_ORIGIN_DEFINITION_DEFAULT_GAME = "mock-origin-definition-default-game";
const ID_OF_ORIGIN_DEFINITION_STANDARD_RULESET = "mock-origin-definition-standard-ruleset";
const LENGTH_OF_EMPTY_COLLECTION = 0;
const COUNT_OF_PLAYERS = 2;
const INDEX_OF_FIRST_DECLARATION = 0;
const INDEX_OF_SECOND_DECLARATION = 1;
const PRIORITY_OF_DEFAULT_OPTION = 10;
const INITIAL_MOCK_VARIANT_SEQUENCE = 1;
const INCREMENT_OF_VARIANT_SEQUENCE = 1;
const COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS = 1;

let nextMockVariantId = INITIAL_MOCK_VARIANT_SEQUENCE;

const createMockCreationRequirements = (
  idOfPrototype: string,
): ResponseOfVariantCreationRequirements_Serialize => ({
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
  idOfPrototype,
  metadataOfGame: { countOfBoardSites: null, countOfPlayers: COUNT_OF_PLAYERS, name: "Adugo" },
});

const optionSelection = (idOfOptionItem: string): OptionSelection => ({
  idOfOptionCategory: ID_OF_OPTION_CATEGORY_END_RULES,
  idOfOptionItem,
});

const matchingOriginsOfVariant = (
  origins: readonly RuleOfOrigin[],
  selections: readonly OptionSelection[],
): VariantInPrototypeList_Serialize["origins"] => {
  const selectionsByCategory = new Map(
    selections.map((selection) => [selection.idOfOptionCategory, selection.idOfOptionItem]),
  );
  return origins
    .filter((origin) =>
      origin.categories.every((category) => {
        const idOfSelectedItem = selectionsByCategory.get(category.idOfOptionCategory);
        return (
          typeof idOfSelectedItem !== "undefined" &&
          category.idsOfAllowedOptionItems.includes(idOfSelectedItem)
        );
      }),
    )
    .map((origin) => ({
      displayName: origin.displayName,
      idOfOriginDefinition: origin.id,
      kind: origin.kind,
    }));
};

const createMockStateOfPrototype = (idOfPrototype: string): StateOfMockPrototype => {
  const creationRequirements = createMockCreationRequirements(idOfPrototype);
  const defaultOrigin: RuleOfOrigin = {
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
    kind: "defaultGame",
    priority: PRIORITY_OF_DEFAULT_OPTION,
  };
  const standardRulesetOrigin: RuleOfOrigin = {
    categories: [
      {
        idOfBaseOptionItem: ID_OF_OPTION_ITEM_CAPTURE_ALL,
        idOfOptionCategory: ID_OF_OPTION_CATEGORY_END_RULES,
        idsOfAllowedOptionItems: [ID_OF_OPTION_ITEM_CAPTURE_ALL, ID_OF_OPTION_ITEM_CAPTURE_FIVE],
        selectionMode: "variation",
      },
    ],
    declarationOrder: INDEX_OF_SECOND_DECLARATION,
    displayName: "Standard Ruleset",
    id: ID_OF_ORIGIN_DEFINITION_STANDARD_RULESET,
    kind: "ruleset",
    priority: LENGTH_OF_EMPTY_COLLECTION,
  };
  const origins = [defaultOrigin, standardRulesetOrigin];
  const selectionsOfDefaultVariant = [optionSelection(ID_OF_OPTION_ITEM_CAPTURE_ALL)];
  const variants: VariantInPrototypeList_Serialize[] = [
    {
      fingerprint: "mock:adugo-default-configuration",
      id: ID_OF_DEFAULT_VARIANT,
      idOfPrototype,
      isActive: true,
      metadataOfGame: { ...creationRequirements.metadataOfGame },
      name: null,
      notes: "",
      optionSelections: selectionsOfDefaultVariant,
      optionsInEffect: ["End Rules: Capture all the dogs"],
      // The stored base Variant can have a partial legacy attribution; reusing it reconciles all Origins.
      origins: [
        {
          displayName: defaultOrigin.displayName,
          idOfOriginDefinition: defaultOrigin.id,
          kind: defaultOrigin.kind,
        },
      ],
    },
  ];

  const prototypeConfiguration: ResponseOfPrototypeConfiguration = {
    categoriesOfOptions: creationRequirements.categoriesOfOptions,
    idOfPrototype,
    originDefinitions: origins.map((origin) => ({
      categories: origin.categories.map((category) => ({ ...category })),
      declarationOrder: origin.declarationOrder,
      displayName: origin.displayName,
      id: origin.id,
      idOfPrototype,
      kind: origin.kind,
      priority: origin.priority,
    })),
  };

  return {
    automaticMaterialization: {
      countOfAutomaticBaseConfigurations: COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS,
      countOfFailedAutomaticBaseConfigurations: LENGTH_OF_EMPTY_COLLECTION,
      countOfSuccessfulAutomaticBaseConfigurations: COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS,
      diagnostics: [],
      idOfPrototype,
    },
    creationRequirements,
    origins,
    prototypeConfiguration,
    variants,
  };
};

const cloneVariant = (
  variant: VariantInPrototypeList_Serialize,
): VariantInPrototypeList_Serialize => ({
  ...variant,
  metadataOfGame: { ...variant.metadataOfGame },
  optionSelections: variant.optionSelections.map((selection) => ({ ...selection })),
  optionsInEffect: [...variant.optionsInEffect],
  origins: variant.origins.map((origin) => ({ ...origin })),
});

const cloneOptionCategories = (
  categories: readonly OptionCategoryOfPrototype_Serialize[],
): OptionCategoryOfPrototype_Serialize[] =>
  categories.map((category) => ({
    ...category,
    items: category.items.map((item) => ({
      ...item,
      arguments: item.arguments.map((argument) => ({ ...argument })),
      headingsOfMenu: [...item.headingsOfMenu],
    })),
    tagsOfArguments: [...category.tagsOfArguments],
  }));

const cloneCreationRequirements = (
  requirements: ResponseOfVariantCreationRequirements_Serialize,
): ResponseOfVariantCreationRequirements_Serialize => ({
  ...requirements,
  categoriesOfOptions: cloneOptionCategories(requirements.categoriesOfOptions),
  defaultOptionsInEffect: [...requirements.defaultOptionsInEffect],
  metadataOfGame: { ...requirements.metadataOfGame },
});

const clonePrototypeConfiguration = (
  configuration: ResponseOfPrototypeConfiguration,
): ResponseOfPrototypeConfiguration => ({
  ...configuration,
  categoriesOfOptions: cloneOptionCategories(configuration.categoriesOfOptions),
  originDefinitions: configuration.originDefinitions.map((origin) => ({
    ...origin,
    categories: origin.categories.map((category) => ({
      ...category,
      idsOfAllowedOptionItems: [...category.idsOfAllowedOptionItems],
    })),
  })),
});

const cloneAutomaticMaterialization = (
  materialization: ResponseOfAutomaticVariantMaterialization_Serialize,
): ResponseOfAutomaticVariantMaterialization_Serialize => ({
  ...materialization,
  diagnostics: materialization.diagnostics.map(
    (diagnostic): DiagnosticOfAutomaticVariantMaterialization_Serialize => ({
      ...diagnostic,
      optionsOfRequest: [...diagnostic.optionsOfRequest],
      origins: diagnostic.origins.map((origin) => ({ ...origin })),
    }),
  ),
});

const STATES_OF_MOCK_PROTOTYPES = new Map<string, StateOfMockPrototype>();

const stateOfMockPrototype = (idOfPrototype: string): StateOfMockPrototype => {
  const existingState = STATES_OF_MOCK_PROTOTYPES.get(idOfPrototype);
  if (typeof existingState !== "undefined") {
    return existingState;
  }

  const state = createMockStateOfPrototype(idOfPrototype);
  STATES_OF_MOCK_PROTOTYPES.set(idOfPrototype, state);
  return state;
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
  variants: readonly VariantInPrototypeList_Serialize[],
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
  categories: readonly OptionCategoryOfPrototype_Serialize[],
  selections: readonly OptionSelection[],
): OptionSelection[] | null => {
  if (selections.length !== categories.length) {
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
  for (const category of categories) {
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

const validateCreationAnnotations = (
  request: RequestToCreateVariantDeserialize,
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

const getMockVariantsOfPrototype = (
  idOfPrototype: string,
): ResultOfMock<VariantInPrototypeList_Serialize[]> => ({
  data: stateOfMockPrototype(idOfPrototype).variants.map(cloneVariant),
  status: "ok",
});

const getMockPrototypeConfiguration = (idOfPrototype: string): ResponseOfPrototypeConfiguration =>
  clonePrototypeConfiguration(stateOfMockPrototype(idOfPrototype).prototypeConfiguration);

const getMockRequirementsForVariantCreation = (
  idOfPrototype: string,
): ResponseOfVariantCreationRequirements_Serialize =>
  cloneCreationRequirements(stateOfMockPrototype(idOfPrototype).creationRequirements);

const getMockAutomaticVariantMaterializationOfPrototype = (
  idOfPrototype: string,
): ResponseOfAutomaticVariantMaterialization_Serialize =>
  cloneAutomaticMaterialization(stateOfMockPrototype(idOfPrototype).automaticMaterialization);

const createMockVariant = (
  request: RequestToCreateVariantDeserialize,
): ResultOfMock<ResponseOfVariantCreation_Serialize> => {
  const state = stateOfMockPrototype(request.idOfPrototype);
  const normalizedSelections = normalizeOptionSelections(
    state.creationRequirements.categoriesOfOptions,
    request.optionSelections,
  );
  if (normalizedSelections === null) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.invalidOptionConfiguration,
      "Select exactly one valid Option Item from every Option Category.",
    );
  }

  const keyOfRequestedSelections = keyOfSelections(normalizedSelections);
  const existingVariant = state.variants.find(
    (variant) => keyOfSelections(variant.optionSelections) === keyOfRequestedSelections,
  );
  if (typeof existingVariant !== "undefined") {
    // Reconcile Origins without changing the existing Variant's annotations or activation.
    existingVariant.origins = matchingOriginsOfVariant(state.origins, normalizedSelections);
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
  if (hasDuplicateName(state.variants, name)) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.nameIsDuplicate,
      "Another variant in this prototype already uses that name.",
      "name",
    );
  }

  const itemsById = new Map(
    state.creationRequirements.categoriesOfOptions.flatMap((category) =>
      category.items.map((item) => [item.id, item] as const),
    ),
  );
  const optionsInEffect = normalizedSelections.map(
    (selection) => itemsById.get(selection.idOfOptionItem)?.selection ?? "",
  );
  const variant: VariantInPrototypeList_Serialize = {
    fingerprint: `mock:${keyOfSelections(normalizedSelections)}`,
    id: `mock-variant-${nextMockVariantId}`,
    idOfPrototype: request.idOfPrototype,
    isActive: request.isActive,
    metadataOfGame: { ...state.creationRequirements.metadataOfGame },
    name,
    notes: request.notes,
    optionSelections: normalizedSelections,
    optionsInEffect,
    origins: matchingOriginsOfVariant(state.origins, normalizedSelections),
  };
  nextMockVariantId += INCREMENT_OF_VARIANT_SEQUENCE;
  state.variants.push(variant);

  return { data: { alreadyExisted: false, variant: cloneVariant(variant) }, status: "ok" };
};

const updateMockActivationOfVariant = (
  request: RequestToUpdateVariantActivations,
): ResultOfMock<null> => {
  const state = STATES_OF_MOCK_PROTOTYPES.get(request.idOfPrototype);
  if (typeof state === "undefined") {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.inspectionOfPrototypeNotFound,
      "The prototype inspection could not be found.",
    );
  }

  const idsOfVariants = new Set(state.variants.map((variant) => variant.id));
  if (!request.updates.every((update) => idsOfVariants.has(update.idOfVariant))) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.invalidUpdateOfActivation,
      "One or more variants do not belong to this prototype.",
    );
  }

  for (const update of request.updates) {
    const variant = state.variants.find((candidate) => candidate.id === update.idOfVariant);
    if (typeof variant !== "undefined") {
      variant.isActive = update.isActive;
    }
  }
  return { data: null, status: "ok" };
};

const updateMockAnnotationsOfVariant = (
  request: RequestToUpdateVariantAnnotationsDeserialize,
): ResultOfMock<ResponseOfVariantUpdate_Serialize> => {
  const state = STATES_OF_MOCK_PROTOTYPES.get(request.idOfPrototype);
  if (typeof state === "undefined") {
    return errorOfMock(ERROR_CODES_OF_VARIANT.variantNotFound, "The variant could not be found.");
  }

  const variant = state.variants.find((candidate) => candidate.id === request.idOfVariant);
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
  if (hasDuplicateName(state.variants, name, variant.id)) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.nameIsDuplicate,
      "Another variant in this prototype already uses that name.",
      "name",
    );
  }

  variant.name = name;
  variant.notes = request.notes;
  return {
    data: {
      ...cloneVariant(variant),
    },
    status: "ok",
  };
};

const resetMockVariants = (): void => {
  STATES_OF_MOCK_PROTOTYPES.clear();
  nextMockVariantId = INITIAL_MOCK_VARIANT_SEQUENCE;
};

export {
  createMockVariant,
  getMockAutomaticVariantMaterializationOfPrototype,
  getMockPrototypeConfiguration,
  getMockRequirementsForVariantCreation,
  getMockVariantsOfPrototype,
  resetMockVariants,
  updateMockActivationOfVariant,
  updateMockAnnotationsOfVariant,
};
