import { IconAlertCircle, IconDownload } from "@tabler/icons-react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { useDeleteMutationOfPrototype } from "@/features/prototypes/api/prototype.mutations";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { BreadcrumbsOfPrototype } from "@/features/prototypes/navigation/breadcrumbs-of-prototype";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/prototype.definition";
import { queriesOfVariant } from "@/features/variants/api/variant.queries";
import { VariantDetailsDialog } from "@/features/variants/components/variant-details-dialog";
import { VariantWorkspace } from "@/features/variants/components/variant-workspace";
import { Route as PrototypeRoute } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { DataTableSkeleton } from "@/shared/components/collections/data-table/views/data-table-skeleton";
import { EmptyDashed } from "@/shared/components/feedback/empty-dashed";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import { NotesSection } from "@/shared/components/resources/notes-section";
import { ResourceDetailActions } from "@/shared/components/resources/resource-detail-actions";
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
  type PrototypeTab,
  getLastSelectedPrototypeTab,
  saveLastSelectedPrototypeTab,
} from "@/shared/lib/prototype-tab-preference";

const TIMEOUT_TO_DOWNLOAD = 1_000;

const downloadSourceFile = (content: string, fileName: string): void => {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.download = fileName;
  anchor.href = objectUrl;
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, TIMEOUT_TO_DOWNLOAD);
};

const PageToDetailPrototype = () => {
  const { idOfProject, idOfPrototype } = PrototypeRoute.useParams();
  const { tab } = PrototypeRoute.useSearch();
  const navigate = useNavigate({ from: "/projects/$idOfProject/prototypes/$idOfPrototype" });
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const { data: prototype } = useSuspenseQuery(
    queriesOfPrototype.detail(idOfProject, idOfPrototype),
  );
  const deleteMutation = useDeleteMutationOfPrototype();
  const [selectedVariant, setSelectedVariant] = useState<DtoOfVariant | null>(null);
  const deleteRecord = async () => await deleteMutation.mutateAsync({ idOfProject, idOfPrototype });
  const handleDeleteSuccess = async () => {
    await navigate({
      params: { idOfProject },
      search: () => ({}),
      to: "/projects/$idOfProject",
    });
  };
  const selectedTab: PrototypeTab = tab ?? getLastSelectedPrototypeTab() ?? "overview";
  const catalogueQuery = useQuery({
    ...queriesOfVariant.catalogue(idOfPrototype),
    enabled: selectedTab === "variants",
    retry: false,
  });
  const handleRetryCatalogue = (): void => {
    catalogueQuery.refetch().catch(() => {
      // The query state renders the refresh failure while retaining cached data.
    });
  };
  const handleVariantDetailsOpenChange = (open: boolean): void => {
    if (!open) {
      setSelectedVariant(null);
    }
  };
  const handleDownloadSource = (): void => {
    downloadSourceFile(prototype.content, prototype.sourceFileName);
  };

  useEffect(() => {
    if (typeof tab !== "undefined") {
      saveLastSelectedPrototypeTab(tab);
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

  let variantsTabContent: ReactNode = null;

  if (catalogueQuery.isPending) {
    variantsTabContent = (
      <DataTableSkeleton columnCount={3} filterCount={2} responsiveMode="horizontal-scroll" />
    );
  } else if (typeof catalogueQuery.data === "undefined") {
    variantsTabContent = (
      <EmptyDashed
        action={
          <Button onClick={handleRetryCatalogue} variant="outline">
            Try again
          </Button>
        }
        description={catalogueQuery.error.message}
        icon={<IconAlertCircle />}
        title="Could not load variants"
      />
    );
  } else {
    variantsTabContent = (
      <VariantWorkspace
        catalogue={catalogueQuery.data}
        idOfPrototype={idOfPrototype}
        key={catalogueQuery.data.idOfPrototype}
        onRetry={handleRetryCatalogue}
        onSelectVariant={setSelectedVariant}
        refreshError={catalogueQuery.error}
      />
    );
  }

  const codeContent = prototype.content;

  return (
    <Page
      actions={
        <ResourceDetailActions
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
            <NotesSection notes={prototype.notes} />
            <Section
              subtitle="Description of the rules on this prototype."
              title="Ludii description"
            >
              <CodeBlock size="sm">
                <CodeBlockHeader>
                  <CodeBlockTitle title={prototype.sourceFileName}>
                    {prototype.sourceFileName}
                  </CodeBlockTitle>
                  <CodeBlockActions>
                    <Button
                      aria-label={`Download ${prototype.sourceFileName}`}
                      onClick={handleDownloadSource}
                      size="icon-xs"
                      title={`Download ${prototype.sourceFileName}`}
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
          {variantsTabContent}
        </TabsContent>
      </Tabs>
      {selectedVariant === null ? null : (
        <VariantDetailsDialog
          key={selectedVariant.id}
          onOpenChange={handleVariantDetailsOpenChange}
          variant={selectedVariant}
        />
      )}
    </Page>
  );
};

export { PageToDetailPrototype };
