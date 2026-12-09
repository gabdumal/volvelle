import type {
  OptionCategoryOfPrototype_Serialize,
  ResponseOfAutomaticVariantMaterialization_Serialize,
  ResponseOfPrototypeConfiguration_Serialize,
} from "@/shared/api/generated/variants/commands";

import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { Section } from "@/shared/components/layout/section";
import { Badge } from "@/shared/components/ui/badge";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";

interface PropsOfPrototypeConfigurationReference {
  configuration: ResponseOfPrototypeConfiguration_Serialize | undefined;
  error: Error | null;
  isLoading: boolean;
  onRetry: () => Promise<void>;
}

interface PropsOfAutomaticMaterializationSummary {
  error: Error | null;
  isLoading: boolean;
  materialization: ResponseOfAutomaticVariantMaterialization_Serialize | undefined;
  onRetry: () => Promise<void>;
}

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

const SectionOfPrototypeConfigurationReference = ({
  configuration,
  error,
  isLoading,
  onRetry,
}: PropsOfPrototypeConfigurationReference) => {
  const state = stateOfQuery({ data: configuration, error, isLoading });

  const content = (() => {
    switch (state.kind) {
      case "loading":
        return (
          <div aria-label="Loading prototype configuration" className="flex flex-col gap-2">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        );

      case "error":
        return (
          <StateOfDataLoadingError
            description="Option categories and origin definitions could not be loaded. Variant listing and creation remain available independently."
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
            <div className="grid min-w-0 gap-5">
              <div className="grid min-w-0 gap-3">
                <h3 className="text-sm font-semibold">Option categories and items</h3>
                {state.data.categoriesOfOptions.length === EMPTY ? (
                  <p className="text-sm text-muted-foreground">No option categories are defined.</p>
                ) : (
                  <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                    {state.data.categoriesOfOptions.map((category) => (
                      <div className="min-w-0 rounded-md border p-3" key={category.id}>
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-medium">{category.heading}</h4>
                          <Badge variant="outline">{category.items.length} items</Badge>
                        </div>
                        <ul className="grid gap-2">
                          {category.items.map((item) => (
                            <li className="min-w-0" key={item.id}>
                              <p className="text-sm">{labelOfOptionItem(item)}</p>
                              {item.description === null ? null : (
                                <p className="text-xs text-muted-foreground">{item.description}</p>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="grid min-w-0 gap-3">
                <h3 className="text-sm font-semibold">Origin definitions</h3>
                {state.data.originDefinitions.length === EMPTY ? (
                  <p className="text-sm text-muted-foreground">
                    No origin definitions are declared.
                  </p>
                ) : (
                  <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                    {state.data.originDefinitions.map((origin) => (
                      <div className="min-w-0 rounded-md border p-3" key={origin.id}>
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-medium">{origin.displayName}</h4>
                          <Badge variant="secondary">
                            {origin.kind === "defaultGame" ? "Default game" : "Ruleset"}
                          </Badge>
                        </div>
                        {origin.categories.length > EMPTY ? (
                          <ul className="grid gap-2">
                            {origin.categories.map((category) => (
                              <li
                                className="text-xs text-muted-foreground"
                                key={category.idOfOptionCategory}
                              >
                                <span className="font-medium text-foreground">
                                  {state.data.categoriesOfOptions.find(
                                    (candidate) => candidate.id === category.idOfOptionCategory,
                                  )?.heading ?? "Option category"}
                                  :
                                </span>{" "}
                                {category.selectionMode === "fixed" ? (
                                  <>
                                    Fixed at{" "}
                                    {labelOfCategoryItem(
                                      state.data.categoriesOfOptions,
                                      category.idOfOptionCategory,
                                      category.idOfBaseOptionItem,
                                    )}
                                  </>
                                ) : (
                                  <>
                                    Varies among{" "}
                                    {category.idsOfAllowedOptionItems
                                      .map((id) =>
                                        labelOfCategoryItem(
                                          state.data.categoriesOfOptions,
                                          category.idOfOptionCategory,
                                          id,
                                        ),
                                      )
                                      .join(", ")}{" "}
                                    (base:{" "}
                                    {labelOfCategoryItem(
                                      state.data.categoriesOfOptions,
                                      category.idOfOptionCategory,
                                      category.idOfBaseOptionItem,
                                    )}
                                    )
                                  </>
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-muted-foreground">No category constraints.</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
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

  return (
    <Section
      subtitle="Read-only option category and origin definition reference. Origins describe attribution; they are not variant presets."
      title="Prototype configuration"
    >
      {content}
    </Section>
  );
};

const SectionOfAutomaticMaterializationSummary = ({
  error,
  isLoading,
  materialization,
  onRetry,
}: PropsOfAutomaticMaterializationSummary) => {
  const state = stateOfQuery({ data: materialization, error, isLoading });

  const content = (() => {
    switch (state.kind) {
      case "loading":
        return (
          <div
            aria-label="Loading automatic materialization results"
            className="flex flex-col gap-2"
          >
            <Skeleton className="h-8 w-full max-w-sm" />
            <Skeleton className="h-12 w-full" />
          </div>
        );

      case "error":
        return (
          <StateOfDataLoadingError
            description="Automatic materialization results could not be loaded. This does not prevent manual variant creation."
            error={state.error}
            onRetry={onRetry}
            title="Could not load automatic materialization results"
          />
        );

      case "idle":
        return null;

      case "data":
        return (
          <>
            <div className="grid min-w-0 gap-3">
              <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Base configurations</dt>
                  <dd className="text-lg font-semibold tabular-nums">
                    {state.data.countOfAutomaticBaseConfigurations}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Materialized</dt>
                  <dd className="text-lg font-semibold tabular-nums">
                    {state.data.countOfSuccessfulAutomaticBaseConfigurations}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Failed</dt>
                  <dd className="text-lg font-semibold tabular-nums">
                    {state.data.countOfFailedAutomaticBaseConfigurations}
                  </dd>
                </div>
              </dl>
              {state.data.countOfFailedAutomaticBaseConfigurations > EMPTY ? (
                <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
                  Automatic base variant materialization failed for one or more configurations. You
                  can still create variants manually.
                </p>
              ) : null}
              {state.data.diagnostics.length > EMPTY ? (
                <div className="grid gap-2">
                  <h3 className="text-sm font-semibold">Diagnostics</h3>
                  {state.data.diagnostics.map((diagnostic) => (
                    <div
                      className="grid min-w-0 gap-1 rounded-md border p-3"
                      key={[
                        diagnostic.code,
                        diagnostic.severity,
                        diagnostic.message,
                        diagnostic.details ?? "",
                        diagnostic.optionsOfRequest.join("|"),
                        diagnostic.origins.map((origin) => origin.idOfOriginDefinition).join("|"),
                      ].join(":")}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={diagnostic.severity === "error" ? "destructive" : "secondary"}
                        >
                          {diagnostic.severity}
                        </Badge>
                        <span className="text-xs text-muted-foreground">{diagnostic.code}</span>
                      </div>
                      <p className="text-sm">{diagnostic.message}</p>
                      {diagnostic.details === null ? null : (
                        <p className="text-xs text-muted-foreground">{diagnostic.details}</p>
                      )}
                      {diagnostic.optionsOfRequest.length > EMPTY ? (
                        <p className="text-xs text-muted-foreground">
                          Requested options: {diagnostic.optionsOfRequest.join(", ")}
                        </p>
                      ) : null}
                      {diagnostic.origins.length > EMPTY ? (
                        <p className="text-xs text-muted-foreground">
                          Origins:{" "}
                          {diagnostic.origins.map((origin) => origin.displayName).join(", ")}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No materialization diagnostics.</p>
              )}
            </div>
            {typeof state.refreshError === "undefined" ? null : (
              <DataRefreshWarning
                description="The last successfully loaded automatic materialization results remain visible."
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

  return (
    <Section
      subtitle="Automatic base variant materialization is independent of the variant list."
      title="Automatic materialization"
    >
      {content}
    </Section>
  );
};

export { SectionOfAutomaticMaterializationSummary, SectionOfPrototypeConfigurationReference };
