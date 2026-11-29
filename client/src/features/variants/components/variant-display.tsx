import type { VariantOrigin } from "@/shared/api/generated/variants/commands";

import { labelOfVariantOrigin } from "@/features/variants/variant.utils";
import { Badge } from "@/shared/components/ui/badge";

interface PropsOfVariantOriginBadges {
  origins: readonly VariantOrigin[];
}

interface PropsOfVariantOptionBadges {
  options: readonly string[];
}

const VariantOriginBadges = ({ origins }: PropsOfVariantOriginBadges) => (
  <div className="flex flex-wrap gap-1.5">
    {origins.map((origin) => (
      <Badge key={JSON.stringify(origin)} variant="secondary">
        {labelOfVariantOrigin(origin)}
      </Badge>
    ))}
  </div>
);

const VariantOptionBadges = ({ options }: PropsOfVariantOptionBadges) => (
  <div className="flex flex-wrap gap-1.5">
    {options.map((option) => (
      <Badge
        className="h-auto max-w-full break-all whitespace-normal"
        key={option}
        variant="secondary"
      >
        {option}
      </Badge>
    ))}
  </div>
);

export { VariantOptionBadges, VariantOriginBadges };
