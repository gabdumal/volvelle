import type {
  OptionOfPrototype_Serialize,
  OriginOfVariant,
  VariantInPrototypeList,
} from "@/shared/api/generated/variants/commands";

type FilterForOriginOfVariant = "all" | "default" | "ruleset" | "unmatched";
type FilterForStatusOfVariant = "all" | "included" | "hidden";

const LENGTH_OF_EMPTY_COLLECTION = 0;

const KIND_OF_ORIGIN_BY_FILTER = {
  default: "defaultGame",
  ruleset: "ruleset",
} as const satisfies Record<
  Exclude<FilterForOriginOfVariant, "all" | "unmatched">,
  OriginOfVariant["kind"]
>;

const labelOfVariant = (variant: VariantInPrototypeList): string =>
  variant.name ?? "Unnamed variant";

const labelOfOriginOfVariant = (origin: OriginOfVariant): string => origin.displayName;

const hasOriginOfType = (
  variant: VariantInPrototypeList,
  filter: FilterForOriginOfVariant,
): boolean => {
  if (filter === "all") {
    return true;
  }

  if (filter === "unmatched") {
    return variant.origins.length === LENGTH_OF_EMPTY_COLLECTION;
  }

  const expectedKind = KIND_OF_ORIGIN_BY_FILTER[filter];
  return variant.origins.some((origin) => origin.kind === expectedKind);
};

const hasOptionSelection = (variant: VariantInPrototypeList, idOfOptionItem: string): boolean =>
  idOfOptionItem === "all" ||
  variant.optionSelections.some((selection) => selection.idOfOptionItem === idOfOptionItem);

const hasStatusOfVariant = (
  variant: VariantInPrototypeList,
  filter: FilterForStatusOfVariant,
): boolean =>
  filter === "all" ||
  (filter === "included" && variant.isActive) ||
  (filter === "hidden" && !variant.isActive);

const searchableTextOfVariant = (
  variant: VariantInPrototypeList,
  options: readonly OptionOfPrototype_Serialize[],
): string => {
  const labelsOfSelections = variant.optionSelections.map((selection) => {
    const option = options.find((candidate) => candidate.id === selection.idOfOption);
    const item = option?.items.find((candidate) => candidate.id === selection.idOfOptionItem);
    return typeof option === "undefined" || typeof item === "undefined"
      ? ""
      : `${option.name} ${item.name}`;
  });

  return [
    variant.name ?? "",
    labelsOfSelections.join(" "),
    variant.origins.map(labelOfOriginOfVariant).join(" "),
  ]
    .join(" ")
    .toLocaleLowerCase();
};

const createActivationUpdates = (
  variants: readonly VariantInPrototypeList[],
  activationByIdOfVariant: Readonly<Partial<Record<string, boolean>>>,
) =>
  variants.flatMap((variant) => {
    const nextIsActive = activationByIdOfVariant[variant.id] ?? variant.isActive;
    return nextIsActive === variant.isActive
      ? []
      : [{ idOfVariant: variant.id, isActive: nextIsActive }];
  });

const countActivationStates = (
  variants: readonly VariantInPrototypeList[],
  activationByIdOfVariant: Readonly<Partial<Record<string, boolean>>>,
) => {
  const countOfIncludedVariants = variants.reduce(
    (count, variant) => count + Number(activationByIdOfVariant[variant.id] ?? variant.isActive),
    LENGTH_OF_EMPTY_COLLECTION,
  );

  return {
    countOfHiddenVariants: variants.length - countOfIncludedVariants,
    countOfIncludedVariants,
  };
};

export {
  countActivationStates,
  createActivationUpdates,
  hasOptionSelection,
  hasOriginOfType,
  hasStatusOfVariant,
  labelOfVariant,
  labelOfOriginOfVariant,
  searchableTextOfVariant,
  type FilterForOriginOfVariant,
  type FilterForStatusOfVariant,
};
