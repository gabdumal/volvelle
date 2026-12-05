import { IconAlertCircle } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import {
  type VariantsForWorkspace,
  WorkspaceOfVariants,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/workspace-of-variants";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { DataLoadingErrorState } from "@/shared/components/feedback/states/data-loading-error-state";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";

const hasVariantsForWorkspace = (
  variants: readonly DtoOfVariant[],
): variants is VariantsForWorkspace => variants.length > EMPTY;

const EmptyStateOfVariantCatalogue = () => (
  <EmptyState
    description="No variants could be generated from this prototype. Review its Ludii description."
    icon={<IconAlertCircle />}
    title="No variants generated"
    tone="danger"
  />
);

interface PropsOfSectionOfVariantsForPrototype {
  idOfProject: string;
  idOfPrototype: string;
  isActive: boolean;
}

const SectionOfVariantsForPrototype = ({
  idOfProject,
  idOfPrototype,
  isActive,
}: PropsOfSectionOfVariantsForPrototype) => {
  const queryOfCatalogue = useQuery({
    ...queriesOfVariant.catalogue(idOfPrototype),
    enabled: isActive,
    retry: false,
  });
  const stateOfCatalogue = stateOfQuery(queryOfCatalogue);
  const retryCatalogue = async (): Promise<void> => {
    await queryOfCatalogue.refetch({ throwOnError: true });
  };

  if (!isActive) {
    return null;
  }

  return (() => {
    switch (stateOfCatalogue.kind) {
      case "loading":
        return (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-9 w-[186.81px] rounded-2xl" />
            <div className="flex flex-col gap-5 pt-1">
              <div className="flex flex-col gap-1">
                <Skeleton className="h-7.25 w-[171.48px]" />
                <Skeleton className="h-[18.5px] w-40" />
              </div>
              <SkeletonOfDataTable
                countOfColumns={3}
                countOfFilters={2}
                responsiveMode="horizontal-scroll"
              />
            </div>
          </div>
        );

      case "error":
        return (
          <DataLoadingErrorState
            description="The variant catalogue could not be loaded. Check the application status and try again."
            error={stateOfCatalogue.error}
            onRetry={retryCatalogue}
            title="Could not load variants"
          />
        );

      case "data":
        if (!hasVariantsForWorkspace(stateOfCatalogue.data.variants)) {
          return <EmptyStateOfVariantCatalogue />;
        }

        return (
          <WorkspaceOfVariants
            idOfProject={idOfProject}
            idOfPrototype={idOfPrototype}
            key={stateOfCatalogue.data.idOfPrototype}
            variants={stateOfCatalogue.data.variants}
          />
        );

      case "idle":
        return null;

      default: {
        const unhandledState: never = stateOfCatalogue;
        throw new Error("Unsupported query state.", { cause: unhandledState });
      }
    }
  })();
};

export { SectionOfVariantsForPrototype };
