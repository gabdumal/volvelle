import type {
  OptionOfPrototype_Serialize,
  OriginDefinitionOfPrototype,
  ResponseOfPrototypeConfiguration_Serialize,
} from "@/shared/api/generated/variants/commands";

import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Section } from "@/shared/components/layout/section";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";

const SectionOfOptions = ({ options }: { options: readonly OptionOfPrototype_Serialize[] }) => (
  <Section headingLevel="h3" title="Options">
    {options.length === EMPTY ? (
      <p className="text-sm text-muted-foreground">No options are defined.</p>
    ) : (
      <ul className="flex min-w-0 flex-wrap gap-3">
        {options.map((option) => (
          <li className="min-w-0 flex-1 basis-92 rounded-2xl border p-3" key={option.id}>
            <Section
              display="grid"
              displayOfPills="flex"
              headingLevel="h4"
              pills={
                <Badge variant="outline">
                  <span className="tabular-nums">{option.items.length}</span> items
                </Badge>
              }
              title={option.name}
            >
              {option.items.length === EMPTY ? (
                <p className="text-sm text-muted-foreground">No items are defined.</p>
              ) : (
                <ul className="grid gap-2">
                  {option.items.map((item) => (
                    <li className="min-w-0" key={item.id}>
                      <p className="text-sm">{item.name}</p>
                      {item.description === null ? null : (
                        <p className="text-xs text-muted-foreground">{item.description}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </li>
        ))}
      </ul>
    )}
  </Section>
);

const labelOfItem = (
  options: readonly OptionOfPrototype_Serialize[],
  idOfOption: string,
  idOfItem: string,
): string => {
  const option = options.find((candidate) => candidate.id === idOfOption);
  return option?.items.find((item) => item.id === idOfItem)?.name ?? "Unknown Item";
};

const labelOfOption = (
  options: readonly OptionOfPrototype_Serialize[],
  idOfOption: string,
): string => options.find((candidate) => candidate.id === idOfOption)?.name ?? "Unknown option";

const SectionOfOriginDefinitions = ({
  options,
  origins,
}: {
  options: readonly OptionOfPrototype_Serialize[];
  origins: readonly OriginDefinitionOfPrototype[];
}) => (
  <Section headingLevel="h3" title="Origins">
    {origins.length === EMPTY ? (
      <p className="text-sm text-muted-foreground">No origins are declared.</p>
    ) : (
      <ul className="flex min-w-0 flex-wrap gap-3">
        {origins.map((origin) => (
          <li className="min-w-0 flex-1 basis-92 rounded-2xl border p-3" key={origin.id}>
            <Section
              display="grid"
              displayOfPills="flex"
              headingLevel="h4"
              pills={
                <Badge variant="secondary">
                  {origin.kind === "defaultGame" ? "Default" : "Ruleset"}
                </Badge>
              }
              title={origin.displayName}
            >
              {origin.options.length === EMPTY ? (
                <p className="text-sm text-muted-foreground">No option definitions.</p>
              ) : (
                <ListOfDescriptionEntries className="gap-y-2 text-sm">
                  {origin.options.map((optionDefinition) => (
                    <EntryOfDescriptionList
                      key={optionDefinition.idOfOption}
                      orientation="vertical"
                      term={labelOfOption(options, optionDefinition.idOfOption)}
                    >
                      <div className="flex flex-wrap gap-1">
                        {optionDefinition.idsOfAllowedItems.map((idOfItem) => {
                          const isBaseItem = idOfItem === optionDefinition.idOfBaseItem;
                          return (
                            <Badge
                              aria-label={isBaseItem ? "Base item" : ""}
                              className="gap-1"
                              key={idOfItem}
                              title={isBaseItem ? "Base item" : ""}
                              variant={isBaseItem ? "default" : "secondary"}
                            >
                              {labelOfItem(options, optionDefinition.idOfOption, idOfItem)}
                            </Badge>
                          );
                        })}
                      </div>
                    </EntryOfDescriptionList>
                  ))}
                </ListOfDescriptionEntries>
              )}
            </Section>
          </li>
        ))}
      </ul>
    )}
  </Section>
);

interface PropsOfPrototypeConfiguration {
  configuration: ResponseOfPrototypeConfiguration_Serialize | undefined;
  error: Error | null;
  isLoading: boolean;
  onRetry: () => Promise<void>;
}

const SectionOfPrototypeConfiguration = ({
  configuration,
  error,
  isLoading,
  onRetry,
}: PropsOfPrototypeConfiguration) => {
  const stateOfPrototypeConfiguration = stateOfQuery({
    data: configuration,
    error,
    isLoading,
  });

  const content = (() => {
    switch (stateOfPrototypeConfiguration.kind) {
      case "loading":
        return (
          <StateOfPendingContent
            className="flex-col gap-6"
            label="Loading prototype configuration…"
          >
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-3">
                <Skeleton className="h-6.75 w-[152.11px]" />
                <div className="flex flex-wrap gap-3">
                  <Skeleton className="h-30 w-full min-w-0 flex-1 basis-92" />
                  <Skeleton className="h-30 w-full min-w-0 flex-1 basis-92" />
                </div>
              </div>
              <div className="flex flex-col gap-3">
                <Skeleton className="h-6.75 w-[208.72px]" />
                <div className="flex flex-wrap gap-3">
                  <Skeleton className="h-30 w-full min-w-0 flex-1 basis-92" />
                  <Skeleton className="h-30 w-full min-w-0 flex-1 basis-92" />
                </div>
              </div>
            </div>
          </StateOfPendingContent>
        );

      case "error":
        return (
          <StateOfDataLoadingError
            description="Options and origin definitions could not be loaded."
            error={stateOfPrototypeConfiguration.error}
            onRetry={onRetry}
            title="Could not load prototype configuration"
          />
        );

      case "idle":
        return (
          <Alert className="text-muted-foreground" role="note">
            Prototype configuration was not loaded for this view.
          </Alert>
        );

      case "data":
        return (
          <>
            {typeof stateOfPrototypeConfiguration.refreshError === "undefined" ? null : (
              <DataRefreshWarning
                description="The last successfully loaded prototype configuration remains visible."
                error={stateOfPrototypeConfiguration.refreshError}
                headingLevel="h3"
                onRetry={onRetry}
              />
            )}

            <SectionOfOptions options={stateOfPrototypeConfiguration.data.options} />

            <SectionOfOriginDefinitions
              options={stateOfPrototypeConfiguration.data.options}
              origins={stateOfPrototypeConfiguration.data.originDefinitions}
            />
          </>
        );

      default: {
        const unhandledState: never = stateOfPrototypeConfiguration;
        throw new Error("Unsupported query state.", {
          cause: unhandledState,
        });
      }
    }
  })();

  return <Section title="Prototype configuration">{content}</Section>;
};

export { SectionOfPrototypeConfiguration };
