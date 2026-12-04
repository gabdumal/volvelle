import { IconAlertCircle } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";

import { queriesOfVariant } from "@/features/variants/api/queries-of-variant";
import { WorkspaceOfVariants } from "@/features/variants/components/workspace-of-variants";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Button } from "@/shared/components/ui/button";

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

  const handleRetryCatalogue = (): void => {
    queryOfCatalogue.refetch().catch(() => {
      // The query state renders the refresh failure while retaining cached data.
    });
  };

  if (!isActive) {
    return null;
  }

  if (queryOfCatalogue.isPending) {
    return (
      <SkeletonOfDataTable
        countOfColumns={3}
        countOfFilters={2}
        responsiveMode="horizontal-scroll"
      />
    );
  }

  if (typeof queryOfCatalogue.data === "undefined") {
    return (
      <EmptyState
        action={
          <Button onClick={handleRetryCatalogue} variant="outline">
            Try again
          </Button>
        }
        description={queryOfCatalogue.error.message}
        icon={<IconAlertCircle />}
        title="Could not load variants"
        variant="dashed"
      />
    );
  }

  return (
    <WorkspaceOfVariants
      catalogue={queryOfCatalogue.data}
      idOfProject={idOfProject}
      idOfPrototype={idOfPrototype}
      key={queryOfCatalogue.data.idOfPrototype}
      onRetry={handleRetryCatalogue}
      refreshError={queryOfCatalogue.error}
    />
  );
};

export { ContentOfPrototypeVariants };
export type { PropsOfContentOfPrototypeVariants };
