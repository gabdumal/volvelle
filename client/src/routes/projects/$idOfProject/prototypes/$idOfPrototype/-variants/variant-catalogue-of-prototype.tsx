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
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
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

interface PropsOfVariantCatalogueOfPrototype {
  idOfProject: string;
  idOfPrototype: string;
  isActive: boolean;
}

const VariantCatalogueOfPrototype = ({
  idOfProject,
  idOfPrototype,
  isActive,
}: PropsOfVariantCatalogueOfPrototype) => {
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
            <div aria-hidden="true" className="flex flex-col gap-2">
              <Skeleton className="h-9 w-[186.81px] rounded-2xl" />
              <div className="flex flex-col gap-5 pt-1">
                <div className="flex flex-col gap-1">
                  <Skeleton className="h-7.25 w-[171.48px]" />
                  <Skeleton className="h-[18.5px] w-40" />
                </div>
              </div>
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
            description="The variant catalogue could not be loaded. Check the application status and try again."
            error={stateOfCatalogue.error}
            onRetry={retryCatalogue}
            title="Could not load variants"
          />
        );

      case "data":
        return (
          <div className="flex min-w-0 flex-col gap-3">
            {typeof stateOfCatalogue.refreshError === "undefined" ? null : (
              <DataRefreshWarning
                error={stateOfCatalogue.refreshError}
                headingLevel="h2"
                onRetry={retryCatalogue}
              />
            )}
            {hasVariantsForWorkspace(stateOfCatalogue.data.variants) ? (
              <WorkspaceOfVariants
                idOfProject={idOfProject}
                idOfPrototype={idOfPrototype}
                key={stateOfCatalogue.data.idOfPrototype}
                variants={stateOfCatalogue.data.variants}
              />
            ) : (
              <EmptyStateOfVariantCatalogue />
            )}
          </div>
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

export { VariantCatalogueOfPrototype };
