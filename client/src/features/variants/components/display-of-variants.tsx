import type { ReactNode } from "react";

import type { OriginOfVariant } from "@/shared/api/generated/variants/commands";

import { labelOfOriginOfVariant } from "@/features/variants/utilities-of-variant";
import { Badge } from "@/shared/components/ui/badge";

interface PropsOfBadgesOfOriginsOfVariant {
  origins: readonly OriginOfVariant[];
}

interface PropsOfBadgesOfOptionsOfVariant {
  options: readonly string[];
}

interface PropsOfBadgeGroupOfVariant {
  items: readonly { key: string; label: ReactNode }[];
}

const BadgeGroupOfVariant = ({ items }: PropsOfBadgeGroupOfVariant) => (
  <div className="flex min-w-0 flex-wrap gap-1.5">
    {items.map(({ key, label }) => (
      <Badge
        className="h-auto max-w-full min-w-0 wrap-anywhere whitespace-normal"
        key={key}
        variant="secondary"
      >
        {label}
      </Badge>
    ))}
  </div>
);

const BadgesOfOriginsOfVariant = ({ origins }: PropsOfBadgesOfOriginsOfVariant) => (
  <BadgeGroupOfVariant
    items={origins.map((origin) => ({
      key: JSON.stringify(origin),
      label: labelOfOriginOfVariant(origin),
    }))}
  />
);

const BadgesOfOptionsOfVariant = ({ options }: PropsOfBadgesOfOptionsOfVariant) => (
  <BadgeGroupOfVariant items={options.map((option) => ({ key: option, label: option }))} />
);

export { BadgesOfOptionsOfVariant, BadgesOfOriginsOfVariant };
