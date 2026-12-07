import type { ReactNode } from "react";

import type {
  OptionCategoryOfPrototype_Serialize,
  OriginOfVariant,
  VariantInPrototypeList,
} from "@/shared/api/generated/variants/commands";

import { labelOfOriginOfVariant } from "@/features/variants/model/utilities-of-variant";
import { Badge } from "@/shared/components/ui/badge";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfBadgesOfVariantOrigins {
  origins: readonly OriginOfVariant[];
}

interface PropsOfBadgesOfVariantOptions {
  options: readonly string[];
}

interface PropsOfBadgesOfVariantOptionSelections {
  categories: readonly OptionCategoryOfPrototype_Serialize[];
  variant: Pick<VariantInPrototypeList, "optionSelections" | "optionsInEffect">;
}

interface PropsOfBadgeGroupOfVariant {
  items: readonly { key: string; label: ReactNode }[];
}

const BadgeGroupOfVariant = ({ items }: PropsOfBadgeGroupOfVariant) => (
  <div className="flex min-w-0 flex-wrap gap-1.5">
    {items.map(({ key, label }) => (
      <Badge className="h-auto max-w-full min-w-0 whitespace-normal" key={key} variant="secondary">
        {label}
      </Badge>
    ))}
  </div>
);

const BadgesOfVariantOrigins = ({ origins }: PropsOfBadgesOfVariantOrigins) => (
  <BadgeGroupOfVariant
    items={origins.map((origin) => ({
      key: JSON.stringify(origin),
      label: labelOfOriginOfVariant(origin),
    }))}
  />
);

const BadgesOfVariantOptions = ({ options }: PropsOfBadgesOfVariantOptions) => (
  <BadgeGroupOfVariant items={options.map((option) => ({ key: option, label: option }))} />
);

const BadgesOfVariantOptionSelections = ({
  categories,
  variant,
}: PropsOfBadgesOfVariantOptionSelections) => {
  const labels = variant.optionSelections.map((selection) => {
    const category = categories.find((candidate) => candidate.id === selection.idOfOptionCategory);
    const item = category?.items.find((candidate) => candidate.id === selection.idOfOptionItem);
    return {
      key: `${selection.idOfOptionCategory}:${selection.idOfOptionItem}`,
      label:
        typeof category === "undefined" || typeof item === "undefined"
          ? null
          : `${category.heading}: ${item.headingsOfMenu.join(" / ")}`,
    };
  });
  const hasCompleteLabels = labels.length > EMPTY && labels.every((item) => item.label !== null);

  if (hasCompleteLabels) {
    return (
      <BadgeGroupOfVariant
        items={labels.flatMap((item) =>
          item.label === null ? [] : [{ ...item, label: item.label }],
        )}
      />
    );
  }

  if (variant.optionsInEffect.length > EMPTY) {
    return <BadgesOfVariantOptions options={variant.optionsInEffect} />;
  }

  return <span className="text-xs text-muted-foreground">Default options</span>;
};

export { BadgesOfVariantOptionSelections, BadgesOfVariantOptions, BadgesOfVariantOrigins };
