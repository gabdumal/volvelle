import { IconAlertCircle, IconPlus } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import type { VariantInPrototypeList } from "@/shared/api/generated/variants/commands";

import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import {
  SectionOfAutomaticMaterializationSummary,
  SectionOfPrototypeConfigurationReference,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/sections-of-prototype-variant-workspace";
import {
  type VariantsForWorkspace,
  WorkspaceOfVariants,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/workspace-of-variants";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";

const hasVariantsForWorkspace = (
  variants: readonly VariantInPrototypeList[],
): variants is VariantsForWorkspace => variants.length > EMPTY;

const EmptyStateOfVariantList = () => (
  <EmptyState
    description="Create a variant manually or add one after reviewing the prototype configuration."
    icon={<IconAlertCircle />}
    title="No variants yet"
    tone="neutral"
  />
);

interface PropsOfListOfVariantsOfPrototype {
  idOfProject: string;
  idOfPrototype: string;
  isActive: boolean;
}

const ListOfVariantsOfPrototype = ({
  idOfProject,
  idOfPrototype,
  isActive,
}: PropsOfListOfVariantsOfPrototype) => {
  const queryOfVariants = useQuery({
    ...queriesOfVariant.list(idOfPrototype),
    enabled: isActive,
    retry: false,
  });
  const queryOfConfiguration = useQuery({
    ...queriesOfVariant.prototypeConfiguration(idOfPrototype),
    enabled: isActive,
    retry: false,
  });
  const queryOfMaterialization = useQuery({
    ...queriesOfVariant.automaticMaterialization(idOfPrototype),
    enabled: isActive,
    retry: false,
  });
  const stateOfVariants = stateOfQuery(queryOfVariants);
  const retryVariants = async (): Promise<void> => {
    await queryOfVariants.refetch({ throwOnError: true });
  };
  const retryConfiguration = async (): Promise<void> => {
    await queryOfConfiguration.refetch({ throwOnError: true });
  };
  const retryMaterialization = async (): Promise<void> => {
    await queryOfMaterialization.refetch({ throwOnError: true });
  };

  if (!isActive) {
    return null;
  }

  return (
    <div className="grid min-w-0 gap-6">
      <Section
        actions={
          <Button
            nativeButton={false}
            render={
              <Link
                params={{ idOfProject, idOfPrototype }}
                search={(previous) => ({ ...previous, tab: "variants" })}
                to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/create"
              />
            }
          >
            <IconPlus aria-hidden="true" />
            Create variant
          </Button>
        }
        subtitle="Browse generated variants, choose which are included, or create a configuration manually."
        title="Variants"
      >
        {(() => {
          switch (stateOfVariants.kind) {
            case "loading":
              return (
                <div className="flex flex-col gap-2">
                  <div aria-hidden="true" className="flex flex-col gap-2">
                    <Skeleton className="h-7.25 w-[171.48px]" />
                    <Skeleton className="h-[18.5px] w-40" />
                  </div>
                  <SkeletonOfDataTable
                    countOfColumns={3}
                    countOfFilters={2}
                    label="Loading variants…"
                    responsiveMode="horizontal-scroll"
                  />
                </div>
              );

            case "error":
              return (
                <StateOfDataLoadingError
                  description="The variant list could not be loaded. The prototype configuration and materialization diagnostics are displayed independently below."
                  error={stateOfVariants.error}
                  onRetry={retryVariants}
                  title="Could not load variants"
                />
              );

            case "data":
              return (
                <div className="flex min-w-0 flex-col gap-3">
                  {typeof stateOfVariants.refreshError === "undefined" ? null : (
                    <DataRefreshWarning
                      error={stateOfVariants.refreshError}
                      headingLevel="h3"
                      onRetry={retryVariants}
                    />
                  )}
                  {hasVariantsForWorkspace(stateOfVariants.data) ? (
                    <WorkspaceOfVariants
                      categoriesOfOptions={queryOfConfiguration.data?.categoriesOfOptions ?? []}
                      idOfProject={idOfProject}
                      idOfPrototype={idOfPrototype}
                      key={idOfPrototype}
                      variants={stateOfVariants.data}
                    />
                  ) : (
                    <EmptyStateOfVariantList />
                  )}
                </div>
              );

            case "idle":
              return null;

            default: {
              const unhandledState: never = stateOfVariants;
              throw new Error("Unsupported query state.", { cause: unhandledState });
            }
          }
        })()}
      </Section>
      <SectionOfPrototypeConfigurationReference
        configuration={queryOfConfiguration.data}
        error={queryOfConfiguration.error}
        isLoading={queryOfConfiguration.isLoading}
        onRetry={retryConfiguration}
      />
      <SectionOfAutomaticMaterializationSummary
        error={queryOfMaterialization.error}
        isLoading={queryOfMaterialization.isLoading}
        materialization={queryOfMaterialization.data}
        onRetry={retryMaterialization}
      />
    </div>
  );
};

export { ListOfVariantsOfPrototype };
