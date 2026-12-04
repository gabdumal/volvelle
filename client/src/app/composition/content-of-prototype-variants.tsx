import { useQuery } from "@tanstack/react-query";

import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { WorkspaceOfVariants } from "@/features/variants/views/workspace-of-variants";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { DataLoadingErrorState } from "@/shared/components/feedback/states/data-loading-error-state";
import { stateOfQuery } from "@/shared/query/state-of-query";

interface PropsOfContentOfPrototypeVariants {
  idOfProject: string;
  idOfPrototype: string;
  isActive: boolean;
}

/** Application-level composition of Prototype navigation and the Variants workspace. */
const ContentOfPrototypeVariants = ({
  idOfProject,
  idOfPrototype,
  isActive,
}: PropsOfContentOfPrototypeVariants) => {
  const queryOfCatalogue = useQuery({
    ...queriesOfVariant.catalogue(idOfPrototype),
    enabled: isActive,
    retry: false,
  });

  const stateOfCatalogue = stateOfQuery(queryOfCatalogue);

  const retryCatalogue = async (): Promise<void> => {
    await queryOfCatalogue.refetch({ throwOnError: true });
  };

  const handleRetryCatalogue = (): void => {
    retryCatalogue().catch(() => {
      // The workspace retains its cached catalogue and shows the refresh warning.
    });
  };

  if (!isActive) {
    return null;
  }

  if (stateOfCatalogue.kind === "loading") {
    return (
      <SkeletonOfDataTable
        countOfColumns={3}
        countOfFilters={2}
        responsiveMode="horizontal-scroll"
      />
    );
  }

  if (stateOfCatalogue.kind === "error") {
    return (
      <DataLoadingErrorState
        description="The variant catalogue could not be loaded. Check the application status and try again."
        error={stateOfCatalogue.error}
        onRetry={retryCatalogue}
        title="Could not load variants"
      />
    );
  }

  if (stateOfCatalogue.kind !== "data") {
    return null;
  }

  return (
    <WorkspaceOfVariants
      catalogue={stateOfCatalogue.data}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      key={stateOfCatalogue.data.idOfPrototype}
      onRetry={handleRetryCatalogue}
      refreshError={stateOfCatalogue.error}
    />
  );
};

export { ContentOfPrototypeVariants };
export type { PropsOfContentOfPrototypeVariants };
