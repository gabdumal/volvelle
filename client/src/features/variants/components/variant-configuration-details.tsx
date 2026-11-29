import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import {
  VariantOptionBadges,
  VariantOriginBadges,
} from "@/features/variants/components/variant-display";
import { labelOfVariantOrigin } from "@/features/variants/variant.utils";
import { Section } from "@/shared/components/layout/section";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfVariantConfigurationDetails {
  variant: DtoOfVariant;
}

const VariantConfigurationDetails = ({ variant }: PropsOfVariantConfigurationDetails) => {
  const metadataDetails = [
    variant.gameMetadata.name,
    variant.gameMetadata.playerCount === null
      ? null
      : `${variant.gameMetadata.playerCount} players`,
    variant.gameMetadata.boardSiteCount === null
      ? null
      : `${variant.gameMetadata.boardSiteCount} board sites`,
  ]
    .filter((detail): detail is string => detail !== null)
    .join(" · ");
  const metadataLabel = metadataDetails.length > EMPTY ? metadataDetails : "Not available";

  return (
    <Section
      subtitle="Read-only information from the successfully compiled Ludii configuration."
      title="Compiled configuration"
    >
      <dl className="grid gap-3">
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
          <dt className="text-xs text-muted-foreground">Primary origin</dt>
          <dd className="text-sm">{labelOfVariantOrigin(variant.primaryOrigin)}</dd>
        </div>
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
          <dt className="text-xs text-muted-foreground">All origins</dt>
          <dd>
            <VariantOriginBadges origins={variant.origins} />
          </dd>
        </div>
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
          <dt className="text-xs text-muted-foreground">Effective options</dt>
          <dd>
            {variant.effectiveOptions.length > EMPTY ? (
              <VariantOptionBadges options={variant.effectiveOptions} />
            ) : (
              <span className="text-sm text-muted-foreground">Default options</span>
            )}
          </dd>
        </div>
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
          <dt className="text-xs text-muted-foreground">Game metadata</dt>
          <dd className="text-sm">{metadataLabel}</dd>
        </div>
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
          <dt className="text-xs text-muted-foreground">Fingerprint</dt>
          <dd>
            <code className="text-xs break-all text-muted-foreground">{variant.fingerprint}</code>
          </dd>
        </div>
      </dl>
    </Section>
  );
};

export { VariantConfigurationDetails };
