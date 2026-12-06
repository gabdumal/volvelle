import type { ReactNode } from "react";

import type { OriginOfVariant } from "@/shared/api/generated/variants/commands";

import { labelOfOriginOfVariant } from "@/features/variants/model/utilities-of-variant";
import { Badge } from "@/shared/components/ui/badge";

interface PropsOfBadgesOfVariantOrigins {
  origins: readonly OriginOfVariant[];
}

interface PropsOfBadgesOfVariantOptions {
  options: readonly string[];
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

export { BadgesOfVariantOptions, BadgesOfVariantOrigins };
