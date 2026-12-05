import { IconDownload } from "@tabler/icons-react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";

import type { TabOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-preferences/-preference-for-prototype-tab";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { useDeleteMutationOfPrototype } from "@/features/prototypes/data-access/mutations-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { usePrototypeTabPreference } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-preferences/-use-prototype-tab-preference";
import { WorkspaceOfVariants } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/workspace-of-variants";
import { Route as RouteOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { createAncestorsOfPrototype } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { DataLoadingErrorState } from "@/shared/components/feedback/states/data-loading-error-state";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { SectionOfResourceDetails } from "@/shared/components/resources/section-of-resource-details";
import { Button } from "@/shared/components/ui/button";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/shared/components/ui/code-block";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { stateOfQuery } from "@/shared/query/state-of-query";

const TIMEOUT_TO_DOWNLOAD = 1_000;

interface PropsOfPageForPrototypeDetails {
  ancestors: readonly AncestorOfResource[];
  prototype: DtoOfPrototype;
  tab?: TabOfPrototype;
}

const SectionOfLudiiDescription = ({
  content,
  nameOfSourceFile,
}: {
  content: string;
  nameOfSourceFile: string;
}) => {
  const handleDownloadSource = (): void => {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.download = nameOfSourceFile;
    anchor.href = objectUrl;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, TIMEOUT_TO_DOWNLOAD);
  };

  return (
    <Section title="Ludii description">
      <CodeBlock size="sm">
        <CodeBlockHeader>
          <CodeBlockTitle title={nameOfSourceFile}>{nameOfSourceFile}</CodeBlockTitle>
          <CodeBlockActions>
            <Button
              aria-label={`Download ${nameOfSourceFile}`}
              onClick={handleDownloadSource}
              size="icon-xs"
              title={`Download ${nameOfSourceFile}`}
              variant="ghost"
            >
              <IconDownload aria-hidden="true" />
            </Button>
            <CodeBlockCopyButton value={content} />
          </CodeBlockActions>
        </CodeBlockHeader>
        <CodeBlockContent lineNumbers>{content}</CodeBlockContent>
      </CodeBlock>
    </Section>
  );
};

const ContentOfPrototypeOverview = ({ prototype }: { prototype: DtoOfPrototype }) => (
  <div className="flex min-w-0 flex-col gap-4">
    <SectionOfResourceDetails notes={prototype.notes} />
    <SectionOfLudiiDescription
      content={prototype.content}
      nameOfSourceFile={prototype.nameOfSourceFile}
    />
  </div>
);

const ContentOfPrototypeVariants = ({
  idOfProject,
  idOfPrototype,
  isActive,
}: {
  idOfProject: string;
  idOfPrototype: string;
  isActive: boolean;
}) => {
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
      // Keep the cached catalogue visible while its refresh warning is displayed.
    });
  };

  if (!isActive) {
    return null;
  }

  return (() => {
    switch (stateOfCatalogue.kind) {
      case "loading":
        return (
          <SkeletonOfDataTable
            countOfColumns={3}
            countOfFilters={2}
            responsiveMode="horizontal-scroll"
          />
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

      case "idle":
        return null;

      default: {
        const unhandledState: never = stateOfCatalogue;
        throw new Error("Unsupported query state.", { cause: unhandledState });
      }
    }
  })();
};

const PageForPrototypeDetails = ({ ancestors, prototype, tab }: PropsOfPageForPrototypeDetails) => {
  const { id: idOfPrototype, idOfProject } = prototype;
  const navigate = useNavigate({ from: "/projects/$idOfProject/prototypes/$idOfPrototype" });
  const deleteMutation = useDeleteMutationOfPrototype();
  const { handleTabChange, selectedTab } = usePrototypeTabPreference(tab);
  const deleteRecord = async () => await deleteMutation.mutateAsync({ idOfProject, idOfPrototype });
  const handleDeleteSuccess = async (): Promise<void> => {
    await navigate({
      params: { idOfProject },
      search: () => ({}),
      to: "/projects/$idOfProject",
    });
  };

  return (
    <Page
      actions={
        <ActionsForResourceDetail
          deleteRecord={deleteRecord}
          editLink={
            <Link
              params={{ idOfProject, idOfPrototype }}
              search={(previous) => previous}
              to="/projects/$idOfProject/prototypes/$idOfPrototype/edit"
            />
          }
          isDeleting={deleteMutation.isPending}
          nameOfRecord={prototype.name}
          namesOfEntity={DEFINITION_OF_PROTOTYPE.names}
          onSuccess={handleDeleteSuccess}
        />
      }
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current={prototype.name} />}
      title={prototype.name}
      width="full"
    >
      <Tabs className="w-full min-w-0" onValueChange={handleTabChange} value={selectedTab}>
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="variants">Variants</TabsTrigger>
        </TabsList>
        <TabsContent className="w-full min-w-0 pt-3" value="overview">
          <ContentOfPrototypeOverview prototype={prototype} />
        </TabsContent>
        <TabsContent className="w-full min-w-0 pt-3" value="variants">
          <ContentOfPrototypeVariants
            idOfProject={idOfProject}
            idOfPrototype={idOfPrototype}
            isActive={selectedTab === "variants"}
          />
        </TabsContent>
      </Tabs>
    </Page>
  );
};

const ComponentForRouteToDetailPrototype = () => {
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();
  const { tab } = RouteOfPrototype.useSearch();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const { data: prototype } = useSuspenseQuery(
    queriesOfPrototype.detail(idOfProject, idOfPrototype),
  );

  return (
    <PageForPrototypeDetails
      ancestors={createAncestorsOfPrototype(project)}
      prototype={prototype}
      tab={tab}
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/")({
  component: ComponentForRouteToDetailPrototype,
});

export { Route };
