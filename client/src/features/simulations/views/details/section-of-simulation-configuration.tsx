import { IconChevronDown } from "@tabler/icons-react";

import type { ConfigurationOfSimulationForDisplay } from "@/features/simulations/data-access/schemas-of-simulation";

import { Section } from "@/shared/components/layout/section";
import {
  ItemOfListOfDescriptions,
  ListOfDescriptions,
} from "@/shared/components/resources/list-of-descriptions";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import { EMPTY, INDEX_OF_FIRST } from "@/shared/lib/utils";

const MAXIMUM_VISIBLE_OPTIONS = 6;

const BadgesOfOptions = ({ options }: { options: readonly string[] }) => (
  <div className="flex min-w-0 flex-wrap gap-1.5">
    {options.map((option) => (
      <Badge
        className="h-auto max-w-full wrap-break-word whitespace-normal"
        key={option}
        variant="secondary"
      >
        {option}
      </Badge>
    ))}
  </div>
);

interface PropsOfListOfEffectiveOptions {
  isAvailable: boolean;
  options: readonly string[];
}

const ListOfEffectiveOptions = ({ isAvailable, options }: PropsOfListOfEffectiveOptions) => {
  if (!isAvailable) {
    return <span className="text-muted-foreground">Unavailable</span>;
  }

  if (options.length === EMPTY) {
    return <span>Default game options</span>;
  }

  const visibleOptions = options.slice(INDEX_OF_FIRST, MAXIMUM_VISIBLE_OPTIONS);
  const remainingOptions = options.slice(MAXIMUM_VISIBLE_OPTIONS);

  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <BadgesOfOptions options={visibleOptions} />
      {remainingOptions.length > EMPTY ? (
        <Collapsible className="w-full">
          <CollapsibleTrigger
            render={
              <Button className="group px-0" size="sm" variant="ghost">
                Show {remainingOptions.length.toLocaleString()} more options
                <IconChevronDown
                  aria-hidden="true"
                  className="transition-transform group-data-[open]:rotate-180"
                />
              </Button>
            }
          />
          <CollapsibleContent className="pt-2">
            <BadgesOfOptions options={remainingOptions} />
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
};

interface PropsOfSectionOfSimulationConfiguration {
  configuration: ConfigurationOfSimulationForDisplay | null;
  countOfTrialsRequested: number;
}

const SectionOfSimulationConfiguration = ({
  configuration,
  countOfTrialsRequested,
}: PropsOfSectionOfSimulationConfiguration) => (
  <Section headingLevel="h2" title="Configuration">
    <ListOfDescriptions>
      <ItemOfListOfDescriptions term="Game">
        {configuration?.variant?.metadataOfGame?.name ?? "Unavailable"}
      </ItemOfListOfDescriptions>
      <ItemOfListOfDescriptions term="Trials">
        <span className="tabular-nums">{countOfTrialsRequested.toLocaleString()}</span>
      </ItemOfListOfDescriptions>
      <ItemOfListOfDescriptions term="Max. turns per player">
        {configuration === null
          ? "Unavailable"
          : (configuration.maxTurnsPerPlayer?.toLocaleString() ?? "No limit")}
      </ItemOfListOfDescriptions>
      <ItemOfListOfDescriptions term="Effective options">
        <ListOfEffectiveOptions
          isAvailable={typeof configuration?.variant !== "undefined"}
          options={configuration?.variant?.optionsInEffect ?? []}
        />
      </ItemOfListOfDescriptions>
      <ItemOfListOfDescriptions term="Ludii version">
        {configuration?.versionOfLudii ?? "Unavailable"}
      </ItemOfListOfDescriptions>
      <ItemOfListOfDescriptions term="Java version">
        {configuration?.versionOfJava ?? "Unavailable"}
      </ItemOfListOfDescriptions>
    </ListOfDescriptions>
  </Section>
);

export { SectionOfSimulationConfiguration };
export type { PropsOfSectionOfSimulationConfiguration };
