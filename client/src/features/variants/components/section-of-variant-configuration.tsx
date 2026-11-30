import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import {
  BadgesOfOptionsOfVariant,
  BadgesOfOriginsOfVariant,
} from "@/features/variants/components/display-of-variants";
import { labelOfOriginOfVariant } from "@/features/variants/utilities-of-variant";
import { Section } from "@/shared/components/layout/section";
import {
  ItemOfListOfDescriptions,
  ListOfDescriptions,
} from "@/shared/components/resources/list-of-descriptions";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfVariantConfiguration {
  variant: DtoOfVariant;
}

const SectionOfVariantConfiguration = ({ variant }: PropsOfSectionOfVariantConfiguration) => {
  const detailsOfMetadata = [
    variant.metadataOfGame.name,
    variant.metadataOfGame.countOfPlayers === null
      ? null
      : `${variant.metadataOfGame.countOfPlayers} players`,
    variant.metadataOfGame.countOfBoardSites === null
      ? null
      : `${variant.metadataOfGame.countOfBoardSites} board sites`,
  ]
    .filter((detail): detail is string => detail !== null)
    .join(" · ");
  const labelOfMetadata = detailsOfMetadata.length > EMPTY ? detailsOfMetadata : "Not available";

  return (
    <Section
      subtitle="Read-only information from the successfully compiled Ludii configuration."
      title="Compiled configuration"
    >
      <ListOfDescriptions>
        <ItemOfListOfDescriptions term="Primary origin">
          {labelOfOriginOfVariant(variant.primaryOrigin)}
        </ItemOfListOfDescriptions>
        <ItemOfListOfDescriptions term="All origins">
          <BadgesOfOriginsOfVariant origins={variant.origins} />
        </ItemOfListOfDescriptions>
        <ItemOfListOfDescriptions term="Options in effect">
          {variant.optionsInEffect.length > EMPTY ? (
            <BadgesOfOptionsOfVariant options={variant.optionsInEffect} />
          ) : (
            <span className="text-muted-foreground">Default options</span>
          )}
        </ItemOfListOfDescriptions>
        <ItemOfListOfDescriptions term="Game metadata">{labelOfMetadata}</ItemOfListOfDescriptions>
        <ItemOfListOfDescriptions term="Fingerprint">
          <code className="text-xs break-all text-muted-foreground">{variant.fingerprint}</code>
        </ItemOfListOfDescriptions>
      </ListOfDescriptions>
    </Section>
  );
};

export { SectionOfVariantConfiguration };
export type { PropsOfSectionOfVariantConfiguration };
