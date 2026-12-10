import type { ReactNode } from "react";

import type {
  OptionOfPrototype_Serialize,
  OriginOfVariant,
  VariantInPrototypeList,
} from "@/shared/api/generated/variants/commands";

import { labelOfOriginOfVariant } from "@/features/variants/model/utilities-of-variant";
import { Badge } from "@/shared/components/ui/badge";

const COUNT_OF_EMPTY_ITEMS = 0;

interface PropsOfBadgesOfVariantOrigins {
  origins: readonly OriginOfVariant[];
}

interface PropsOfBadgesOfVariantOptionSelections {
  options: readonly OptionOfPrototype_Serialize[];
  variant: Pick<VariantInPrototypeList, "optionSelections">;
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

const BadgesOfVariantOptionSelections = ({
  options,
  variant,
}: PropsOfBadgesOfVariantOptionSelections) => {
  const items = variant.optionSelections.map((selection) => {
    const option = options.find((candidate) => candidate.id === selection.idOfOption);
    const item = option?.items.find((candidate) => candidate.id === selection.idOfOptionItem);
    return {
      key: `${selection.idOfOption}:${selection.idOfOptionItem}`,
      label:
        typeof option === "undefined" || typeof item === "undefined"
          ? "Option selection unavailable"
          : `${option.name}: ${item.name}`,
    };
  });

  return items.length === COUNT_OF_EMPTY_ITEMS ? (
    <span className="text-muted-foreground">No option–item selections.</span>
  ) : (
    <BadgeGroupOfVariant items={items} />
  );
};

export { BadgesOfVariantOptionSelections, BadgesOfVariantOrigins };
