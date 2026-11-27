import type { DtoOfVariant, VariantOrigin } from "@/shared/api/generated/variants/commands";

type VariantOriginFilter = "all" | "default" | "ruleset" | "cartesian";
type VariantStatusFilter = "all" | "included" | "hidden";

interface FiltersOfVariants {
  origin: VariantOriginFilter;
  query: string;
  status: VariantStatusFilter;
}

const EMPTY_COLLECTION_LENGTH = 0;

const ORIGIN_KIND_BY_FILTER = {
  cartesian: "cartesianCombination",
  default: "defaultGame",
  ruleset: "ruleset",
} as const satisfies Record<Exclude<VariantOriginFilter, "all">, VariantOrigin["kind"]>;

const labelOfVariant = (variant: DtoOfVariant): string =>
  variant.name ??
  (variant.effectiveOptions.length > EMPTY_COLLECTION_LENGTH
    ? variant.effectiveOptions.join(" · ")
    : "Default configuration");

const labelOfVariantOrigin = (origin: VariantOrigin): string => {
  if (origin.kind === "defaultGame") {
    return "Default game";
  }

  if (origin.kind === "ruleset") {
    const heading = origin.heading.trim();
    return heading.length > EMPTY_COLLECTION_LENGTH ? `Ruleset · ${heading}` : "Ruleset";
  }

  return "Option combination";
};

const hasOriginOfType = (variant: DtoOfVariant, filter: VariantOriginFilter): boolean => {
  if (filter === "all") {
    return true;
  }

  const expectedKind = ORIGIN_KIND_BY_FILTER[filter];
  return variant.origins.some((origin) => origin.kind === expectedKind);
};

const filterVariants = (
  variants: readonly DtoOfVariant[],
  filters: FiltersOfVariants,
  activationById: Readonly<Partial<Record<string, boolean>>>,
): DtoOfVariant[] => {
  const normalizedQuery = filters.query.trim().toLocaleLowerCase();

  return variants.filter((variant) => {
    const isActive = activationById[variant.id] ?? variant.isActive;
    if (filters.status === "included" && !isActive) {
      return false;
    }
    if (filters.status === "hidden" && isActive) {
      return false;
    }
    if (!hasOriginOfType(variant, filters.origin)) {
      return false;
    }
    if (normalizedQuery.length === EMPTY_COLLECTION_LENGTH) {
      return true;
    }

    const searchableText = [
      variant.name ?? "",
      variant.effectiveOptions.join(" "),
      variant.origins.map(labelOfVariantOrigin).join(" "),
    ]
      .join(" ")
      .toLocaleLowerCase();

    return searchableText.includes(normalizedQuery);
  });
};

const createActivationUpdates = (
  variants: readonly DtoOfVariant[],
  activationById: Readonly<Partial<Record<string, boolean>>>,
) =>
  variants.flatMap((variant) => {
    const nextIsActive = activationById[variant.id] ?? variant.isActive;
    return nextIsActive === variant.isActive
      ? []
      : [{ idOfVariant: variant.id, isActive: nextIsActive }];
  });

const countActivationStates = (
  variants: readonly DtoOfVariant[],
  activationById: Readonly<Partial<Record<string, boolean>>>,
) => {
  const includedCount = variants.reduce(
    (count, variant) => count + Number(activationById[variant.id] ?? variant.isActive),
    EMPTY_COLLECTION_LENGTH,
  );

  return {
    hiddenCount: variants.length - includedCount,
    includedCount,
  };
};

export {
  countActivationStates,
  createActivationUpdates,
  filterVariants,
  hasOriginOfType,
  labelOfVariant,
  labelOfVariantOrigin,
  type FiltersOfVariants,
  type VariantOriginFilter,
  type VariantStatusFilter,
};
