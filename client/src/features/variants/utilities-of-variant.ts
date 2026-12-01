import type { DtoOfVariant, OriginOfVariant } from "@/shared/api/generated/variants/commands";

type FilterForOriginOfVariant = "all" | "default" | "ruleset" | "cartesian";
type FilterForStatusOfVariant = "all" | "included" | "hidden";

const LENGTH_OF_EMPTY_COLLECTION = 0;

const KIND_OF_ORIGIN_BY_FILTER = {
  cartesian: "cartesianCombination",
  default: "defaultGame",
  ruleset: "ruleset",
} as const satisfies Record<Exclude<FilterForOriginOfVariant, "all">, OriginOfVariant["kind"]>;

const labelOfVariant = (variant: DtoOfVariant): string =>
  variant.name ??
  (variant.optionsInEffect.length > LENGTH_OF_EMPTY_COLLECTION
    ? variant.optionsInEffect.join(" · ")
    : "Default configuration");

const labelOfOriginOfVariant = (origin: OriginOfVariant): string => {
  if (origin.kind === "defaultGame") {
    return "Default game";
  }

  if (origin.kind === "ruleset") {
    const heading = origin.heading.trim();
    return heading.length > LENGTH_OF_EMPTY_COLLECTION ? `Ruleset · ${heading}` : "Ruleset";
  }

  return "Option combination";
};

const hasOriginOfType = (variant: DtoOfVariant, filter: FilterForOriginOfVariant): boolean => {
  if (filter === "all") {
    return true;
  }

  const expectedKind = KIND_OF_ORIGIN_BY_FILTER[filter];
  return variant.origins.some((origin) => origin.kind === expectedKind);
};

const hasOptionInEffect = (variant: DtoOfVariant, filter: string): boolean =>
  filter === "all" || variant.optionsInEffect.includes(filter);

const hasStatusOfVariant = (variant: DtoOfVariant, filter: FilterForStatusOfVariant): boolean =>
  filter === "all" ||
  (filter === "included" && variant.isActive) ||
  (filter === "hidden" && !variant.isActive);

const searchableTextOfVariant = (variant: DtoOfVariant): string =>
  [
    variant.name ?? "",
    variant.optionsInEffect.join(" "),
    variant.origins.map(labelOfOriginOfVariant).join(" "),
  ]
    .join(" ")
    .toLocaleLowerCase();

const createActivationUpdates = (
  variants: readonly DtoOfVariant[],
  activationByIdOfVariant: Readonly<Partial<Record<string, boolean>>>,
) =>
  variants.flatMap((variant) => {
    const nextIsActive = activationByIdOfVariant[variant.id] ?? variant.isActive;
    return nextIsActive === variant.isActive
      ? []
      : [{ idOfVariant: variant.id, isActive: nextIsActive }];
  });

const countActivationStates = (
  variants: readonly DtoOfVariant[],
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
  hasOptionInEffect,
  hasOriginOfType,
  hasStatusOfVariant,
  labelOfVariant,
  labelOfOriginOfVariant,
  searchableTextOfVariant,
  type FilterForOriginOfVariant,
  type FilterForStatusOfVariant,
};
