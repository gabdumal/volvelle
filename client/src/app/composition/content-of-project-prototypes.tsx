import { useQuery } from "@tanstack/react-query";

import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { TableOfPrototypes } from "@/features/prototypes/tables/table-of-prototypes";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { EmptyStateForCollection } from "@/shared/components/collections/empty-state-for-collection";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { DataLoadingErrorState } from "@/shared/components/feedback/states/data-loading-error-state";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";

interface PropsOfContentOfProjectPrototypes {
  idOfProject: string;
  onSearchChange: (value: string) => void;
  queryOfSearch: string;
}

/** Application-level composition of a Project page and its deferred Prototype collection. */
const ContentOfProjectPrototypes = ({
  idOfProject,
  onSearchChange,
  queryOfSearch,
}: PropsOfContentOfProjectPrototypes) => {
  const queryOfPrototypes = useQuery(queriesOfPrototype.list(idOfProject));
  const stateOfPrototypes = stateOfQuery(queryOfPrototypes);

  const retryLoadingPrototypes = async (): Promise<void> => {
    await queryOfPrototypes.refetch({ throwOnError: true });
  };

  if (stateOfPrototypes.kind === "loading") {
    return <SkeletonOfDataTable />;
  }

  if (stateOfPrototypes.kind === "error") {
    return (
      <DataLoadingErrorState
        description="The prototypes for this project could not be loaded. Check the application status and try again."
        error={stateOfPrototypes.error}
        onRetry={retryLoadingPrototypes}
        title="Prototypes could not be loaded"
      />
    );
  }

  if (stateOfPrototypes.kind !== "data") {
    return null;
  }

  return (
    <>
      {stateOfPrototypes.error === null ? null : (
        <ErrorAlert
          description="The prototype list could not be refreshed. Previously loaded information is still shown."
          error={stateOfPrototypes.error}
          title="Prototype list may be out of date"
        />
      )}
      {stateOfPrototypes.data.length === EMPTY ? (
        <EmptyStateForCollection
          description="Add a Ludii description to start exploring the rule configurations for this game."
          nameOfEntity={DEFINITION_OF_PROTOTYPE.names.singular}
        />
      ) : (
        <TableOfPrototypes
          data={stateOfPrototypes.data}
          onSearchChange={onSearchChange}
          valueOfSearch={queryOfSearch}
        />
      )}
    </>
  );
};

export { ContentOfProjectPrototypes };
export type { PropsOfContentOfProjectPrototypes };
