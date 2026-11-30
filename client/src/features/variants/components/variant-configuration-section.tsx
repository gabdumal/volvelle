import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import {
  VariantOptionBadges,
  VariantOriginBadges,
} from "@/features/variants/components/variant-display";
import { labelOfVariantOrigin } from "@/features/variants/variant.utils";
import { Section } from "@/shared/components/layout/section";
import {
  DescriptionList,
  DescriptionListItem,
} from "@/shared/components/resources/description-list";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfVariantConfigurationSection {
  variant: DtoOfVariant;
}

const VariantConfigurationSection = ({ variant }: PropsOfVariantConfigurationSection) => {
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
      <DescriptionList>
        <DescriptionListItem term="Primary origin">
          {labelOfVariantOrigin(variant.primaryOrigin)}
        </DescriptionListItem>
        <DescriptionListItem term="All origins">
          <VariantOriginBadges origins={variant.origins} />
        </DescriptionListItem>
        <DescriptionListItem term="Effective options">
          {variant.effectiveOptions.length > EMPTY ? (
            <VariantOptionBadges options={variant.effectiveOptions} />
          ) : (
            <span className="text-muted-foreground">Default options</span>
          )}
        </DescriptionListItem>
        <DescriptionListItem term="Game metadata">{metadataLabel}</DescriptionListItem>
        <DescriptionListItem term="Fingerprint">
          <code className="text-xs break-all text-muted-foreground">{variant.fingerprint}</code>
        </DescriptionListItem>
      </DescriptionList>
    </Section>
  );
};

export { VariantConfigurationSection };
export type { PropsOfVariantConfigurationSection };
