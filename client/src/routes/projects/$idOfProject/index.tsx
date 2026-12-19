import { IconPlus } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Link,
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";

import type { ResponseOfProjectDetails } from "@/shared/api/generated/projects/commands";
import type { PrototypeInProjectList } from "@/shared/api/generated/prototypes/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { useDeleteMutationOfProject } from "@/features/projects/data-access/mutations-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { Route as RouteOfProject } from "@/routes/projects/$idOfProject/route";
import { createAncestorsOfProject } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { DataTableOfEntities } from "@/shared/components/collections/data-table-of-entities";
import { createColumnsOfEntity } from "@/shared/components/collections/data-table/columns/create-columns-of-entity";
import { MobileRowOfResource } from "@/shared/components/collections/mobile-row-of-resource";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import { ActionsOfDetailsOfResource } from "@/shared/components/resources/actions-of-details-of-resource";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { SectionOfDetailsOfResource } from "@/shared/components/resources/section-of-details-of-resource";
import { Button } from "@/shared/components/ui/button";
import {
  DEFAULT_SEARCH_OF_COLLECTION,
  SCHEMA_OF_SEARCH_OF_COLLECTION,
  createHandlerForChangingCollectionSearch,
} from "@/shared/router/search-for-collection";

interface PropsOfPageToViewProjectDetails {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  onSearchChange: (value: string) => void;
  project: ResponseOfProjectDetails;
  queryOfSearch: string;
}

const DESCRIPTION_OF_EMPTY_PROTOTYPE_LIST =
  "Add a Ludii description to start exploring the rule configurations for this game.";

const columnsOfPrototypes = createColumnsOfEntity<PrototypeInProjectList>({
  getSearchableText: (prototype) => `${prototype.name} ${prototype.notes}`,
  namesOfEntity: DEFINITION_OF_PROTOTYPE.names,
  renderNameLink: (prototype) => (
    <Link
      params={{ idOfProject: prototype.idOfProject, idOfPrototype: prototype.id }}
      search={{ tab: "overview" }}
      to="/projects/$idOfProject/prototypes/$idOfPrototype"
    />
  ),
});

const MobileRowOfPrototype = ({ record: prototype }: { record: PrototypeInProjectList }) => (
  <MobileRowOfResource
    name={prototype.name}
    render={
      <Link
        params={{ idOfProject: prototype.idOfProject, idOfPrototype: prototype.id }}
        search={{ tab: "overview" }}
        to="/projects/$idOfProject/prototypes/$idOfPrototype"
      />
    }
  />
);

const TableOfPrototypes = ({
  data,
  onSearchChange,
  valueOfSearch,
}: {
  data: PrototypeInProjectList[];
  onSearchChange: (value: string) => void;
  valueOfSearch: string;
}) => (
  <DataTableOfEntities
    columns={columnsOfPrototypes}
    data={data}
    descriptionOfEmptyCollection={DESCRIPTION_OF_EMPTY_PROTOTYPE_LIST}
    getRowId={(prototype) => prototype.id}
    headingLevel="h3"
    namesOfEntity={DEFINITION_OF_PROTOTYPE.names}
    onSearchChange={onSearchChange}
    rowForMobile={MobileRowOfPrototype}
    valueOfSearch={valueOfSearch}
  />
);

const CollectionOfPrototypesOfProject = ({
  idOfProject,
  onSearchChange,
  queryOfSearch,
}: Pick<PropsOfPageToViewProjectDetails, "idOfProject" | "onSearchChange" | "queryOfSearch">) => {
  const queryOfPrototypes = useSuspenseQuery(queriesOfPrototype.list(idOfProject));

  return (
    <TableOfPrototypes
      data={queryOfPrototypes.data}
      onSearchChange={onSearchChange}
      valueOfSearch={queryOfSearch}
    />
  );
};

const PageToViewProjectDetails = ({
  ancestors,
  idOfProject,
  onSearchChange,
  project,
  queryOfSearch,
}: PropsOfPageToViewProjectDetails) => {
  const deleteMutation = useDeleteMutationOfProject();
  const navigate = useNavigate();
  const deleteRecord = async () => await deleteMutation.mutateAsync(project.id);
  const handleDeleteSuccess = async (): Promise<void> => {
    await navigate({ to: "/projects" });
  };

  return (
    <Page
      actions={
        <ActionsOfDetailsOfResource
          deleteRecord={deleteRecord}
          editLink={<Link params={{ idOfProject: project.id }} to="/projects/$idOfProject/edit" />}
          isDeleting={deleteMutation.isPending}
          nameOfRecord={project.name}
          namesOfEntity={DEFINITION_OF_PROJECT.names}
          onSuccess={handleDeleteSuccess}
        />
      }
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current={project.name} />}
      title={project.name}
      width="full"
    >
      <SectionOfDetailsOfResource notes={project.notes} />

      <Section
        pills={
          <Button
            nativeButton={false}
            render={<Link params={{ idOfProject }} to="/projects/$idOfProject/prototypes/create" />}
            size="sm"
          >
            <IconPlus aria-hidden="true" />
            Create prototype
          </Button>
        }
        title="Prototypes"
      >
        <CollectionOfPrototypesOfProject
          idOfProject={idOfProject}
          onSearchChange={onSearchChange}
          queryOfSearch={queryOfSearch}
        />
      </Section>
    </Page>
  );
};

const ViewOfProjectDetails = () => {
  const { idOfProject } = RouteOfProject.useParams();
  const { searchTerm: termOfSearch } = useSearch({ from: "/projects/$idOfProject/" });
  const navigate = useNavigate({ from: "/projects/$idOfProject/" });
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  const handleSearchChange = createHandlerForChangingCollectionSearch(async (termOfSearch) => {
    await navigate({
      replace: true,
      search: (previous) => ({ ...previous, searchTerm: termOfSearch }),
    });
  });

  return (
    <PageToViewProjectDetails
      ancestors={createAncestorsOfProject()}
      idOfProject={idOfProject}
      onSearchChange={handleSearchChange}
      project={project}
      queryOfSearch={termOfSearch}
    />
  );
};

// Keep TanStack Router options in this order; their declaration order affects TypeScript inference.
/* oxlint-disable sort-keys */
const Route = createFileRoute("/projects/$idOfProject/")({
  component: ViewOfProjectDetails,
  validateSearch: SCHEMA_OF_SEARCH_OF_COLLECTION,
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH_OF_COLLECTION)],
  },
  // Search filtering is client-side; the prototype collection does not depend on it.
  loader: async ({ context, params }) =>
    await context.queryClient.query(queriesOfPrototype.list(params.idOfProject)),
});
/* oxlint-enable sort-keys */

export { Route };
