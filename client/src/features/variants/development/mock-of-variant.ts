import type {
  CommandErrorOfVariant,
  OptionOfPrototype_Serialize,
  OptionSelection,
  OriginDefinitionOfPrototype,
  RequestToCreateVariant_Deserialize as RequestToCreateVariantDeserialize,
  RequestToUpdateVariantActivations,
  RequestToUpdateVariantAnnotations_Deserialize,
  ResponseOfPrototypeConfiguration_Serialize,
  ResponseOfVariantCreationRequirements_Serialize,
  ResponseOfVariantCreation_Serialize,
  ResponseOfVariantUpdate_Serialize,
  VariantInPrototypeList_Serialize,
} from "@/shared/api/generated/variants/commands";

import { ERROR_CODES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/errors";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { countGraphemes } from "@/shared/lib/strings";

type RequestToUpdateVariantAnnotationsDeserialize = RequestToUpdateVariantAnnotations_Deserialize;

type ResultOfMock<TData> =
  | { data: TData; status: "ok" }
  | { error: CommandErrorOfVariant; status: "error" };

interface StateOfMockPrototype {
  creationRequirements: ResponseOfVariantCreationRequirements_Serialize;
  prototypeConfiguration: ResponseOfPrototypeConfiguration_Serialize;
  variants: VariantInPrototypeList_Serialize[];
}

const ID_OF_DEFAULT_VARIANT = "00000000-0000-4000-8000-000000000001";
const ID_OF_END_RULES_OPTION = "mock-option-end-rules";
const ID_OF_ITEM_CAPTURE_ALL = "mock-option-item-capture-all-dogs";
const ID_OF_ITEM_CAPTURE_FIVE = "mock-option-item-capture-five-dogs";
const ID_OF_ORIGIN_DEFAULT_GAME = "mock-origin-definition-default-game";
const ID_OF_ORIGIN_STANDARD_RULESET = "mock-origin-definition-standard-ruleset";
const INDEX_OF_FIRST_DECLARATION = 0;
const INDEX_OF_SECOND_DECLARATION = 1;
const INITIAL_MOCK_VARIANT_SEQUENCE = 1;
const INCREMENT_OF_VARIANT_SEQUENCE = 1;
const LENGTH_OF_EMPTY_COLLECTION = 0;
const INDEX_NOT_FOUND = -1;
const COUNT_OF_VARIANTS_TO_REMOVE = 1;

let nextMockVariantId = INITIAL_MOCK_VARIANT_SEQUENCE;

const createMockOptions = (idOfPrototype: string): OptionOfPrototype_Serialize[] => [
  {
    declarationOrder: INDEX_OF_FIRST_DECLARATION,
    id: ID_OF_END_RULES_OPTION,
    idOfPrototype,
    items: [
      {
        declarationOrder: INDEX_OF_FIRST_DECLARATION,
        description: "Win by capturing all opposing dogs.",
        id: ID_OF_ITEM_CAPTURE_ALL,
        name: "Capture all the dogs",
      },
      {
        declarationOrder: INDEX_OF_SECOND_DECLARATION,
        description: "Win by capturing at least five opposing dogs.",
        id: ID_OF_ITEM_CAPTURE_FIVE,
        name: "Capture at least five dogs",
      },
    ],
    name: "End Rules",
  },
];

const createMockCreationRequirements = (
  idOfPrototype: string,
): ResponseOfVariantCreationRequirements_Serialize => {
  const options = createMockOptions(idOfPrototype);
  return {
    defaultOriginDefinition: {
      declarationOrder: INDEX_OF_FIRST_DECLARATION,
      displayName: "Default game",
      id: ID_OF_ORIGIN_DEFAULT_GAME,
      idOfPrototype,
      kind: "defaultGame",
      options: [
        {
          idOfBaseItem: ID_OF_ITEM_CAPTURE_ALL,
          idOfOption: ID_OF_END_RULES_OPTION,
          idsOfAllowedItems: [ID_OF_ITEM_CAPTURE_ALL],
          selectionMode: "fixed",
        },
      ],
    },
    idOfPrototype,
    options,
  };
};

const optionSelection = (idOfOptionItem: string): OptionSelection => ({
  idOfOption: ID_OF_END_RULES_OPTION,
  idOfOptionItem,
});

// This mock mirrors the backend's returned associations for development data only.
const matchingOriginsOfVariant = (
  origins: readonly OriginDefinitionOfPrototype[],
  selections: readonly OptionSelection[],
): VariantInPrototypeList_Serialize["origins"] => {
  const selectionsByOption = new Map(
    selections.map((selection) => [selection.idOfOption, selection.idOfOptionItem]),
  );
  return origins
    .filter((origin) =>
      origin.options.every((option) => {
        const idOfSelectedItem = selectionsByOption.get(option.idOfOption);
        return (
          typeof idOfSelectedItem !== "undefined" &&
          option.idsOfAllowedItems.includes(idOfSelectedItem)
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
  const defaultOrigin = creationRequirements.defaultOriginDefinition;
  const standardRulesetOrigin: OriginDefinitionOfPrototype = {
    declarationOrder: INDEX_OF_SECOND_DECLARATION,
    displayName: "Standard Ruleset",
    id: ID_OF_ORIGIN_STANDARD_RULESET,
    idOfPrototype,
    kind: "ruleset",
    options: [
      {
        idOfBaseItem: ID_OF_ITEM_CAPTURE_ALL,
        idOfOption: ID_OF_END_RULES_OPTION,
        idsOfAllowedItems: [ID_OF_ITEM_CAPTURE_ALL, ID_OF_ITEM_CAPTURE_FIVE],
        selectionMode: "variation",
      },
    ],
  };
  const originDefinitions = [defaultOrigin, standardRulesetOrigin];
  const selectionsOfDefaultVariant = [optionSelection(ID_OF_ITEM_CAPTURE_ALL)];
  const variants: VariantInPrototypeList_Serialize[] = [
    {
      fingerprint: "mock:adugo-default-configuration",
      id: ID_OF_DEFAULT_VARIANT,
      idOfPrototype,
      isActive: true,
      name: null,
      notes: "",
      optionSelections: selectionsOfDefaultVariant,
      origins: matchingOriginsOfVariant(originDefinitions, selectionsOfDefaultVariant),
    },
  ];

  const prototypeConfiguration: ResponseOfPrototypeConfiguration_Serialize = {
    idOfPrototype,
    options: creationRequirements.options,
    originDefinitions,
  };

  return { creationRequirements, prototypeConfiguration, variants };
};

const cloneVariant = (
  variant: VariantInPrototypeList_Serialize,
): VariantInPrototypeList_Serialize => ({
  ...variant,
  optionSelections: variant.optionSelections.map((selection) => ({ ...selection })),
  origins: variant.origins.map((origin) => ({ ...origin })),
});

const cloneOptions = (
  options: readonly OptionOfPrototype_Serialize[],
): OptionOfPrototype_Serialize[] =>
  options.map((option) => ({
    ...option,
    items: option.items.map((item) => ({ ...item })),
  }));

const cloneOriginDefinition = (
  origin: OriginDefinitionOfPrototype,
): OriginDefinitionOfPrototype => ({
  ...origin,
  options: origin.options.map((option) => ({
    ...option,
    idsOfAllowedItems: [...option.idsOfAllowedItems],
  })),
});

const cloneCreationRequirements = (
  requirements: ResponseOfVariantCreationRequirements_Serialize,
): ResponseOfVariantCreationRequirements_Serialize => ({
  ...requirements,
  defaultOriginDefinition: cloneOriginDefinition(requirements.defaultOriginDefinition),
  options: cloneOptions(requirements.options),
});

const clonePrototypeConfiguration = (
  configuration: ResponseOfPrototypeConfiguration_Serialize,
): ResponseOfPrototypeConfiguration_Serialize => ({
  ...configuration,
  options: cloneOptions(configuration.options),
  originDefinitions: configuration.originDefinitions.map(cloneOriginDefinition),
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
    .map((selection) => `${selection.idOfOption}:${selection.idOfOptionItem}`)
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
  options: readonly OptionOfPrototype_Serialize[],
  selections: readonly OptionSelection[],
): OptionSelection[] | null => {
  if (selections.length !== options.length) {
    return null;
  }

  const selectionsByOption = new Map<string, string>();
  for (const selection of selections) {
    if (selectionsByOption.has(selection.idOfOption)) {
      return null;
    }
    selectionsByOption.set(selection.idOfOption, selection.idOfOptionItem);
  }

  const normalized: OptionSelection[] = [];
  for (const option of options) {
    const idOfOptionItem = selectionsByOption.get(option.id);
    if (
      typeof idOfOptionItem === "undefined" ||
      !option.items.some((item) => item.id === idOfOptionItem)
    ) {
      return null;
    }
    normalized.push({ idOfOption: option.id, idOfOptionItem });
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
      "A variant name cannot be blank.",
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

const getMockPrototypeConfiguration = (
  idOfPrototype: string,
): ResponseOfPrototypeConfiguration_Serialize =>
  clonePrototypeConfiguration(stateOfMockPrototype(idOfPrototype).prototypeConfiguration);

const getMockRequirementsForVariantCreation = (
  idOfPrototype: string,
): ResponseOfVariantCreationRequirements_Serialize =>
  cloneCreationRequirements(stateOfMockPrototype(idOfPrototype).creationRequirements);

const createMockVariant = (
  request: RequestToCreateVariantDeserialize,
): ResultOfMock<ResponseOfVariantCreation_Serialize> => {
  const state = stateOfMockPrototype(request.idOfPrototype);
  const normalizedSelections = normalizeOptionSelections(
    state.creationRequirements.options,
    request.optionSelections,
  );
  if (normalizedSelections === null) {
    return errorOfMock(
      ERROR_CODES_OF_VARIANT.invalidOptionConfiguration,
      "Select exactly one valid item for every option.",
    );
  }

  const keyOfRequestedSelections = keyOfSelections(normalizedSelections);
  const existingVariant = state.variants.find(
    (variant) => keyOfSelections(variant.optionSelections) === keyOfRequestedSelections,
  );
  if (typeof existingVariant !== "undefined") {
    existingVariant.origins = matchingOriginsOfVariant(
      state.prototypeConfiguration.originDefinitions,
      normalizedSelections,
    );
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

  const variant: VariantInPrototypeList_Serialize = {
    fingerprint: `mock:${keyOfSelections(normalizedSelections)}`,
    id: `mock-variant-${nextMockVariantId}`,
    idOfPrototype: request.idOfPrototype,
    isActive: request.isActive,
    name,
    notes: request.notes,
    optionSelections: normalizedSelections,
    origins: matchingOriginsOfVariant(
      state.prototypeConfiguration.originDefinitions,
      normalizedSelections,
    ),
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
    return errorOfMock(ERROR_CODES_OF_PROTOTYPE.prototypeNotFound, "The prototype was not found.");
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
  return { data: cloneVariant(variant), status: "ok" };
};

const deleteMockVariant = (idOfPrototype: string, idOfVariant: string): ResultOfMock<null> => {
  const state = STATES_OF_MOCK_PROTOTYPES.get(idOfPrototype);
  if (typeof state === "undefined") {
    return errorOfMock(ERROR_CODES_OF_VARIANT.variantNotFound, "The variant could not be found.");
  }

  const indexOfVariant = state.variants.findIndex((variant) => variant.id === idOfVariant);
  if (indexOfVariant === INDEX_NOT_FOUND) {
    return errorOfMock(ERROR_CODES_OF_VARIANT.variantNotFound, "The variant could not be found.");
  }

  state.variants.splice(indexOfVariant, COUNT_OF_VARIANTS_TO_REMOVE);
  return { data: null, status: "ok" };
};

const resetMockVariants = (): void => {
  STATES_OF_MOCK_PROTOTYPES.clear();
  nextMockVariantId = INITIAL_MOCK_VARIANT_SEQUENCE;
};

export {
  createMockVariant,
  deleteMockVariant,
  getMockPrototypeConfiguration,
  getMockRequirementsForVariantCreation,
  getMockVariantsOfPrototype,
  resetMockVariants,
  updateMockActivationOfVariant,
  updateMockAnnotationsOfVariant,
};
