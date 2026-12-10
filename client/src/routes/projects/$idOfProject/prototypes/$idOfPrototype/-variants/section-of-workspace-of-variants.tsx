import { IconPlus } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import type {
  OptionCategoryOfPrototype_Serialize,
  VariantInPrototypeList,
} from "@/shared/api/generated/variants/commands";

import { DEFINITION_OF_VARIANT } from "@/features/variants/data-access/definition-of-variant";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import {
  type VariantsForWorkspace,
  WorkspaceOfVariants,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/workspace-of-variants";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { EmptyStateForCollection } from "@/shared/components/collections/empty-state-for-collection";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";

const SkeletonOfWorkspaceOfVariants = () => (
  <div className="flex flex-col gap-3">
    <Skeleton className="h-9 w-[179.81px]" />
    <div className="flex flex-col gap-3">
      <div aria-hidden="true" className="flex flex-col gap-2">
        <Skeleton className="h-6.75 w-[166.22px]" />
        <Skeleton className="h-[18.5px] w-44" />
      </div>
      <SkeletonOfDataTable
        countOfColumns={3}
        countOfFilters={2}
        label="Loading variants…"
        responsiveMode="horizontal-scroll"
      />
    </div>
  </div>
);

const EmptyStateForWorkspaceOfVariants = () => (
  <EmptyStateForCollection
    description="Variants describe a configuration of options on a prototype."
    headingLevel="h3"
    nameOfEntity={DEFINITION_OF_VARIANT.names.singular}
  />
);

const hasVariantsForWorkspace = (
  variants: readonly VariantInPrototypeList[],
): variants is VariantsForWorkspace => variants.length > EMPTY;

interface PropsOfSectionOfWorkspaceOfVariants {
  categoriesOfOptions: OptionCategoryOfPrototype_Serialize[];
  idOfProject: string;
  idOfPrototype: string;
  isActive: boolean;
}

const SectionOfWorkspaceOfVariants = ({
  categoriesOfOptions,
  idOfProject,
  idOfPrototype,
  isActive,
}: PropsOfSectionOfWorkspaceOfVariants) => {
  const queryOfVariants = useQuery({
    ...queriesOfVariant.list(idOfPrototype),
    enabled: isActive,
    retry: false,
  });

  const stateOfVariants = stateOfQuery(queryOfVariants);

  const retryVariants = async (): Promise<void> => {
    await queryOfVariants.refetch({ throwOnError: true });
  };

  return (
    <Section
      pills={
        <Button
          nativeButton={false}
          render={
            <Link
              params={{ idOfProject, idOfPrototype }}
              search={(previous) => ({ ...previous, tab: "variants" })}
              to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/create"
            />
          }
          size="sm"
        >
          <IconPlus aria-hidden="true" />
          Create variant
        </Button>
      }
      subtitle="Browse generated variants, included them, or create new ones."
      title="Variants"
    >
      {(() => {
        switch (stateOfVariants.kind) {
          case "loading":
            return <SkeletonOfWorkspaceOfVariants />;

          case "error":
            return (
              <StateOfDataLoadingError
                description="The list of variants could not be loaded."
                error={stateOfVariants.error}
                onRetry={retryVariants}
                title="Could not load variants"
              />
            );

          case "data":
            return (
              <>
                {typeof stateOfVariants.refreshError === "undefined" ? null : (
                  <DataRefreshWarning
                    error={stateOfVariants.refreshError}
                    headingLevel="h3"
                    onRetry={retryVariants}
                  />
                )}

                {hasVariantsForWorkspace(stateOfVariants.data) ? (
                  <WorkspaceOfVariants
                    categoriesOfOptions={categoriesOfOptions}
                    idOfProject={idOfProject}
                    idOfPrototype={idOfPrototype}
                    key={idOfPrototype}
                    variants={stateOfVariants.data}
                  />
                ) : (
                  <EmptyStateForWorkspaceOfVariants />
                )}
              </>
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
  );
};

export { SectionOfWorkspaceOfVariants };
export type { PropsOfSectionOfWorkspaceOfVariants };
