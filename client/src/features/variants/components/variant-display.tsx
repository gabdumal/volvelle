import type { DtoOfVariant, VariantOrigin } from "@/shared/api/generated/variants/commands";

import { labelOfVariant, labelOfVariantOrigin } from "@/features/variants/variant.utils";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";

interface PropsOfVariantNameButton {
  disabled?: boolean;
  onSelect: (variant: DtoOfVariant) => void;
  variant: DtoOfVariant;
}

interface PropsOfVariantOriginBadges {
  origins: readonly VariantOrigin[];
}

interface PropsOfVariantOptionBadges {
  options: readonly string[];
}

const VariantNameButton = ({ disabled = false, onSelect, variant }: PropsOfVariantNameButton) => {
  const handleSelect = (): void => {
    onSelect(variant);
  };

  return (
    <Button
      aria-label={`Open variant: ${labelOfVariant(variant)}`}
      className="h-auto max-w-full justify-start px-0 text-left font-medium whitespace-normal"
      disabled={disabled}
      onClick={handleSelect}
      variant="link"
    >
      {labelOfVariant(variant)}
    </Button>
  );
};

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

export { VariantNameButton, VariantOptionBadges, VariantOriginBadges };
