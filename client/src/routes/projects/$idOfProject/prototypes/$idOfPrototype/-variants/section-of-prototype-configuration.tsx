import type {
  OptionCategoryOfPrototype_Serialize,
  ResponseOfPrototypeConfiguration_Serialize,
} from "@/shared/api/generated/variants/commands";

import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { Section } from "@/shared/components/layout/section";
import { Badge } from "@/shared/components/ui/badge";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";

const labelOfOptionItem = (item: OptionCategoryOfPrototype_Serialize["items"][number]): string =>
  item.headingsOfMenu.join(" / ");

const labelOfCategoryItem = (
  categories: readonly OptionCategoryOfPrototype_Serialize[],
  idOfCategory: string,
  idOfItem: string,
): string => {
  const category = categories.find((candidate) => candidate.id === idOfCategory);
  const item = category?.items.find((candidate) => candidate.id === idOfItem);
  return typeof category === "undefined" || typeof item === "undefined"
    ? "Unresolved option item"
    : labelOfOptionItem(item);
};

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
  const state = stateOfQuery({ data: configuration, error, isLoading });

  const content = (() => {
    switch (state.kind) {
      case "loading":
        return (
          <div aria-label="Loading prototype configuration" className="flex flex-col gap-6">
            <div className="flex flex-col gap-3">
              <Skeleton className="h-6.75 w-[152.11px]" />
              <div className="grid gap-3 @2xl/page:grid-cols-2">
                <Skeleton className="h-30 w-full" />
                <Skeleton className="h-30 w-full" />
              </div>
            </div>
            <div className="flex flex-col gap-3">
              <Skeleton className="h-6.75 w-[208.72px]" />
              <div className="grid gap-3 @2xl/page:grid-cols-2">
                <Skeleton className="h-30 w-full" />
                <Skeleton className="h-30 w-full" />
              </div>
            </div>
          </div>
        );

      case "error":
        return (
          <StateOfDataLoadingError
            description="Option categories and origin definitions could not be loaded."
            error={state.error}
            onRetry={onRetry}
            title="Could not load prototype configuration"
          />
        );

      case "idle":
        return null;

      case "data":
        return (
          <>
            <div className="grid min-w-0 gap-[inherit]">
              <Section headingLevel="h3" title="Options and items">
                {state.data.categoriesOfOptions.length === EMPTY ? (
                  <p className="text-sm text-muted-foreground">No option categories are defined.</p>
                ) : (
                  <ul className="grid min-w-0 gap-3 @2xl/page:grid-cols-2">
                    {state.data.categoriesOfOptions.map((category) => (
                      <li className="min-w-0 rounded-2xl border p-3" key={category.id}>
                        <Section
                          display="grid"
                          displayOfPills="flex"
                          headingLevel="h4"
                          pills={<Badge variant="outline">{category.items.length} items</Badge>}
                          title={category.heading}
                        >
                          <ul className="grid gap-2">
                            {category.items.map((item) => (
                              <li className="min-w-0" key={item.id}>
                                <p className="text-sm">{labelOfOptionItem(item)}</p>
                                {item.description === null ? null : (
                                  <p className="text-xs text-muted-foreground">
                                    {item.description}
                                  </p>
                                )}
                              </li>
                            ))}
                          </ul>
                        </Section>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section headingLevel="h3" title="Prominent configurations">
                {state.data.originDefinitions.length === EMPTY ? (
                  <p className="text-sm text-muted-foreground">
                    No prominent configurations are declared.
                  </p>
                ) : (
                  <ul className="grid min-w-0 gap-3 @2xl/page:grid-cols-2">
                    {state.data.originDefinitions.map((origin) => (
                      <li className="min-w-0 rounded-2xl border p-3" key={origin.id}>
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
                          {origin.categories.length > EMPTY ? (
                            <ul className="grid gap-2">
                              {origin.categories.map((category) => (
                                <li
                                  className="text-xs text-muted-foreground"
                                  key={category.idOfOptionCategory}
                                >
                                  <dt className="font-medium text-foreground">
                                    {state.data.categoriesOfOptions.find(
                                      (candidate) => candidate.id === category.idOfOptionCategory,
                                    )?.heading ?? "Option category"}
                                  </dt>
                                  <dd>
                                    {category.selectionMode === "fixed" ? (
                                      <div className="flex flex-col">
                                        Fixed at:{" "}
                                        {labelOfCategoryItem(
                                          state.data.categoriesOfOptions,
                                          category.idOfOptionCategory,
                                          category.idOfBaseOptionItem,
                                        )}
                                        .
                                      </div>
                                    ) : (
                                      <div className="flex flex-col">
                                        <span>
                                          Varies among:{" "}
                                          {category.idsOfAllowedOptionItems
                                            .map((id) =>
                                              labelOfCategoryItem(
                                                state.data.categoriesOfOptions,
                                                category.idOfOptionCategory,
                                                id,
                                              ),
                                            )
                                            .join(", ")}
                                          .
                                        </span>
                                        <span>
                                          Base:{" "}
                                          {labelOfCategoryItem(
                                            state.data.categoriesOfOptions,
                                            category.idOfOptionCategory,
                                            category.idOfBaseOptionItem,
                                          )}
                                          .
                                        </span>
                                      </div>
                                    )}
                                  </dd>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs text-muted-foreground">No option constraints.</p>
                          )}
                        </Section>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            </div>

            {typeof state.refreshError === "undefined" ? null : (
              <DataRefreshWarning
                description="The last successfully loaded prototype configuration remains visible."
                error={state.refreshError}
                headingLevel="h3"
                onRetry={onRetry}
              />
            )}
          </>
        );

      default: {
        const unhandledState: never = state;
        throw new Error("Unsupported query state.", {
          cause: unhandledState,
        });
      }
    }
  })();

  return <Section title="Prototype configuration">{content}</Section>;
};

export { SectionOfPrototypeConfiguration };
