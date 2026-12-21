import { IconChevronDown } from "@tabler/icons-react";

import type { ConfigurationOfSimulationForDisplay } from "@/features/simulations/data-access/schemas-of-simulation";

import { Section } from "@/shared/components/layout/section";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import { EMPTY, INDEX_OF_FIRST } from "@/shared/lib/utils";

const MAXIMUM_VISIBLE_SELECTIONS = 6;

const getValueOfMaximumTurnsPerPlayer = (
  configuration: ConfigurationOfSimulationForDisplay | null,
) => {
  if (configuration === null) {
    return "Unavailable";
  }

  if (typeof configuration.maxTurnsPerPlayer === "number") {
    return configuration.maxTurnsPerPlayer.toLocaleString();
  }

  return "No limit";
};

type SelectionOfOptionForDisplay =
  ConfigurationOfSimulationForDisplay["variant"]["selections"][number];

const BadgesOfOptionSelections = ({
  selections,
}: {
  selections: readonly SelectionOfOptionForDisplay[];
}) => (
  <div className="flex min-w-0 flex-wrap gap-1.5">
    {selections.map((selection) => (
      <Badge
        className="h-auto max-w-full wrap-break-word whitespace-normal"
        key={`${selection.nameOfOption}:${selection.nameOfItem}`}
        variant="secondary"
      >
        {selection.nameOfOption}: {selection.nameOfItem}
      </Badge>
    ))}
  </div>
);

interface PropsOfOptionSelectionSnapshot {
  selections: readonly SelectionOfOptionForDisplay[];
}

const OptionSelectionSnapshot = ({ selections }: PropsOfOptionSelectionSnapshot) => {
  if (selections.length === EMPTY) {
    return <span>No options were selected.</span>;
  }

  const visibleSelections = selections.slice(INDEX_OF_FIRST, MAXIMUM_VISIBLE_SELECTIONS);
  const remainingSelections = selections.slice(MAXIMUM_VISIBLE_SELECTIONS);

  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <BadgesOfOptionSelections selections={visibleSelections} />
      {remainingSelections.length > EMPTY ? (
        <Collapsible className="w-full">
          <CollapsibleTrigger
            render={
              <Button className="group px-0" size="sm" variant="ghost">
                Show{" "}
                <span className="tabular-nums">{remainingSelections.length.toLocaleString()}</span>{" "}
                more selections
                <IconChevronDown
                  aria-hidden="true"
                  className="transition-transform group-data-open:rotate-180"
                />
              </Button>
            }
          />
          <CollapsibleContent className="pt-2">
            <BadgesOfOptionSelections selections={remainingSelections} />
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
    <ListOfDescriptionEntries>
      <EntryOfDescriptionList term="Trials">
        <span className="tabular-nums">{countOfTrialsRequested.toLocaleString()}</span>
      </EntryOfDescriptionList>
      <EntryOfDescriptionList term="Max. turns per player role">
        <span className="tabular-nums">{getValueOfMaximumTurnsPerPlayer(configuration)}</span>
      </EntryOfDescriptionList>
      <EntryOfDescriptionList term="Options">
        {configuration === null ? (
          "Unavailable"
        ) : (
          <OptionSelectionSnapshot selections={configuration.variant.selections} />
        )}
      </EntryOfDescriptionList>
      <EntryOfDescriptionList term="Ludii version">
        {configuration?.versionOfLudii ?? "Unavailable"}
      </EntryOfDescriptionList>
      <EntryOfDescriptionList term="Java version">
        {configuration?.versionOfJava ?? "Unavailable"}
      </EntryOfDescriptionList>
    </ListOfDescriptionEntries>
  </Section>
);

export { SectionOfSimulationConfiguration };
