import { useSuspenseQuery } from "@tanstack/react-query";

import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { TableOfPrototypes } from "@/features/prototypes/tables/table-of-prototypes";
import { EmptyStateForCollection } from "@/shared/components/collections/empty-state-for-collection";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfContentOfProjectPrototypes {
  idOfProject: string;
  onSearchChange: (value: string) => void;
  queryOfSearch: string;
}

/** Application-level composition of a Project page and its Prototype collection. */
const ContentOfProjectPrototypes = ({
  idOfProject,
  onSearchChange,
  queryOfSearch,
}: PropsOfContentOfProjectPrototypes) => {
  const { data: prototypes } = useSuspenseQuery(queriesOfPrototype.list(idOfProject));

  if (prototypes.length === EMPTY) {
    return (
      <EmptyStateForCollection
        description="Add a Ludii description to start exploring the rule configurations for this game."
        nameOfEntity={DEFINITION_OF_PROTOTYPE.names.singular}
      />
    );
  }

  return (
    <TableOfPrototypes
      data={prototypes}
      onSearchChange={onSearchChange}
      valueOfSearch={queryOfSearch}
    />
  );
};

export { ContentOfProjectPrototypes };
export type { PropsOfContentOfProjectPrototypes };
