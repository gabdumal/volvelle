import type { ReactNode } from "react";

import type { VariantOrigin } from "@/shared/api/generated/variants/commands";

import { labelOfVariantOrigin } from "@/features/variants/variant.utils";
import { Badge } from "@/shared/components/ui/badge";

interface PropsOfVariantOriginBadges {
  origins: readonly VariantOrigin[];
}

interface PropsOfVariantOptionBadges {
  options: readonly string[];
}

interface PropsOfVariantBadgeGroup {
  items: readonly { key: string; label: ReactNode }[];
}

const VariantBadgeGroup = ({ items }: PropsOfVariantBadgeGroup) => (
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

const VariantOriginBadges = ({ origins }: PropsOfVariantOriginBadges) => (
  <VariantBadgeGroup
    items={origins.map((origin) => ({
      key: JSON.stringify(origin),
      label: labelOfVariantOrigin(origin),
    }))}
  />
);

const VariantOptionBadges = ({ options }: PropsOfVariantOptionBadges) => (
  <VariantBadgeGroup items={options.map((option) => ({ key: option, label: option }))} />
);

export { VariantOptionBadges, VariantOriginBadges };
