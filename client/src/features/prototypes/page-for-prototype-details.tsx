import { IconAlertCircle, IconDownload } from "@tabler/icons-react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";

import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { useDeleteMutationOfPrototype } from "@/features/prototypes/api/mutations-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/api/queries-of-prototype";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/definition-of-prototype";
import { BreadcrumbsOfPrototype } from "@/features/prototypes/navigation/breadcrumbs-of-prototype";
import { queriesOfVariant } from "@/features/variants/api/queries-of-variant";
import { WorkspaceOfVariants } from "@/features/variants/components/workspace-of-variants";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";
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
import {
  type TabOfPrototype,
  getLastSelectedTabOfPrototype,
  saveLastSelectedTabOfPrototype,
} from "@/shared/lib/preference-for-prototype-tab";

const TIMEOUT_TO_DOWNLOAD = 1_000;

const downloadSourceFile = (content: string, nameOfFile: string): void => {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.download = nameOfFile;
  anchor.href = objectUrl;
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, TIMEOUT_TO_DOWNLOAD);
};

interface PropsOfPageForPrototypeDetails {
  idOfProject: string;
  idOfPrototype: string;
  tab?: TabOfPrototype;
}

const PageForPrototypeDetails = ({
  idOfProject,
  idOfPrototype,
  tab,
}: PropsOfPageForPrototypeDetails) => {
  const navigate = useNavigate({ from: "/projects/$idOfProject/prototypes/$idOfPrototype" });
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const { data: prototype } = useSuspenseQuery(
    queriesOfPrototype.detail(idOfProject, idOfPrototype),
  );
  const deleteMutation = useDeleteMutationOfPrototype();
  const deleteRecord = async () => await deleteMutation.mutateAsync({ idOfProject, idOfPrototype });
  const handleDeleteSuccess = async () => {
    await navigate({
      params: { idOfProject },
      search: () => ({}),
      to: "/projects/$idOfProject",
    });
  };
  const selectedTab: TabOfPrototype = tab ?? getLastSelectedTabOfPrototype() ?? "overview";
  const queryOfCatalogue = useQuery({
    ...queriesOfVariant.catalogue(idOfPrototype),
    enabled: selectedTab === "variants",
    retry: false,
  });
  const handleRetryCatalogue = (): void => {
    queryOfCatalogue.refetch().catch(() => {
      // The query state renders the refresh failure while retaining cached data.
    });
  };
  const handleDownloadSource = (): void => {
    downloadSourceFile(prototype.content, prototype.nameOfSourceFile);
  };

  useEffect(() => {
    if (typeof tab !== "undefined") {
      saveLastSelectedTabOfPrototype(tab);
      return;
    }

    navigate({
      replace: true,
      search: (previous) => ({ ...previous, tab: selectedTab }),
      viewTransition: false,
    }).catch(() => {
      // A newer navigation can supersede initial preference restoration.
    });
  }, [navigate, selectedTab, tab]);

  const handleTabChange = (value: string): void => {
    if (value !== "overview" && value !== "variants") {
      return;
    }

    navigate({
      replace: true,
      search: (previous) => ({ ...previous, tab: value }),
      viewTransition: false,
    }).catch(() => {
      // The selected tab remains represented by the last committed route state.
    });
  };

  let contentOfVariantsTab: ReactNode = null;

  if (queryOfCatalogue.isPending) {
    contentOfVariantsTab = (
      <SkeletonOfDataTable
        countOfColumns={3}
        countOfFilters={2}
        responsiveMode="horizontal-scroll"
      />
    );
  } else if (typeof queryOfCatalogue.data === "undefined") {
    contentOfVariantsTab = (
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
  } else {
    contentOfVariantsTab = (
      <WorkspaceOfVariants
        catalogue={queryOfCatalogue.data}
        idOfProject={idOfProject}
        idOfPrototype={idOfPrototype}
        key={queryOfCatalogue.data.idOfPrototype}
        onRetry={handleRetryCatalogue}
        refreshError={queryOfCatalogue.error}
      />
    );
  }

  const codeContent = prototype.content;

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
      breadcrumbs={<BreadcrumbsOfPrototype current={prototype.name} project={project} />}
      subtitle="Prototype's description and its variants."
      title={prototype.name}
      width="full"
    >
      <Tabs className="min-w-0" onValueChange={handleTabChange} value={selectedTab}>
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="variants">Variants</TabsTrigger>
        </TabsList>
        <TabsContent className="pt-3" value="overview">
          <div className="flex min-w-0 flex-col gap-4">
            <SectionOfResourceDetails notes={prototype.notes} />
            <Section
              subtitle="Description of the rules on this prototype."
              title="Ludii description"
            >
              <CodeBlock size="sm">
                <CodeBlockHeader>
                  <CodeBlockTitle title={prototype.nameOfSourceFile}>
                    {prototype.nameOfSourceFile}
                  </CodeBlockTitle>
                  <CodeBlockActions>
                    <Button
                      aria-label={`Download ${prototype.nameOfSourceFile}`}
                      onClick={handleDownloadSource}
                      size="icon-xs"
                      title={`Download ${prototype.nameOfSourceFile}`}
                      variant="ghost"
                    >
                      <IconDownload aria-hidden="true" />
                    </Button>
                    <CodeBlockCopyButton value={codeContent} />
                  </CodeBlockActions>
                </CodeBlockHeader>
                <CodeBlockContent lineNumbers>{prototype.content}</CodeBlockContent>
              </CodeBlock>
            </Section>
          </div>
        </TabsContent>
        <TabsContent className="pt-3" value="variants">
          {contentOfVariantsTab}
        </TabsContent>
      </Tabs>
    </Page>
  );
};

export { PageForPrototypeDetails };
export type { PropsOfPageForPrototypeDetails };
