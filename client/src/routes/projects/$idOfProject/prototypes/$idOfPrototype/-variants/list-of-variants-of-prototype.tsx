import { IconAlertCircle } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";

import type { VariantInPrototypeList } from "@/shared/api/generated/variants/commands";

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
  variants: readonly VariantInPrototypeList[],
): variants is VariantsForWorkspace => variants.length > EMPTY;

const EmptyStateOfVariantList = () => (
  <EmptyState
    description="No variants are attached to this prototype yet."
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
  const stateOfVariants = stateOfQuery(queryOfVariants);
  const retryVariants = async (): Promise<void> => {
    await queryOfVariants.refetch({ throwOnError: true });
  };

  if (!isActive) {
    return null;
  }

  return (() => {
    switch (stateOfVariants.kind) {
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
            description="The variant list could not be loaded. Check the application status and try again."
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
                headingLevel="h2"
                onRetry={retryVariants}
              />
            )}
            {hasVariantsForWorkspace(stateOfVariants.data) ? (
              <WorkspaceOfVariants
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
  })();
};

export { ListOfVariantsOfPrototype };
