import { IconDownload } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";

import type { ResponseOfPrototypeDetails } from "@/shared/api/generated/prototypes/commands";

import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { useDeleteMutationOfPrototype } from "@/features/prototypes/data-access/mutations-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { queriesOfVariant } from "@/features/variants/data-access/queries-of-variant";
import {
  KEY_OF_LAST_PROTOTYPE_TAB,
  type TabOfPrototype,
  isTabOfPrototype,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-preferences/preference-for-prototype-tab";
import { SectionsOfVariants } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-variants/sections-of-variants";
import { Route as RouteOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { createAncestorsOfPrototype } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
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
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/shared/components/ui/code-block";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { reportError } from "@/shared/diagnostics/report-error";
import {
  getStoredApplicationPreference,
  useApplicationPreferences,
} from "@/shared/providers/provider-for-application-preferences";

const TIMEOUT_TO_DOWNLOAD = 1_000;

interface PropsOfPageToViewPrototypeDetails {
  ancestors: readonly AncestorOfResource[];
  prototype: ResponseOfPrototypeDetails;
  tab: TabOfPrototype;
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

const OverviewOfPrototype = ({ prototype }: { prototype: ResponseOfPrototypeDetails }) => (
  <>
    <SectionOfDetailsOfResource notes={prototype.notes} />

    <SectionOfLudiiDescription
      content={prototype.content}
      nameOfSourceFile={prototype.nameOfSourceFile}
    />
  </>
);

const PageToViewPrototypeDetails = ({
  ancestors,
  prototype,
  tab,
}: PropsOfPageToViewPrototypeDetails) => {
  const { id: idOfPrototype, idOfProject } = prototype;
  const navigate = useNavigate({ from: "/projects/$idOfProject/prototypes/$idOfPrototype" });
  const deleteMutation = useDeleteMutationOfPrototype();
  const { setPreference } = useApplicationPreferences();
  const selectedTab = tab;
  const handleTabChange = (value: string): void => {
    if (isTabOfPrototype(value)) {
      setPreference(KEY_OF_LAST_PROTOTYPE_TAB, value);
      navigate({
        replace: true,
        search: (previous) => ({ ...previous, tab: value }),
        viewTransition: false,
      }).catch((error: unknown) => {
        reportError(error, {
          boundary: "route",
          component: "PageToViewPrototypeDetails",
          feature: "prototypes",
          operation: "changeTab",
          resource: idOfPrototype,
        });
      });
    }
  };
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
        <ActionsOfDetailsOfResource
          deleteRecord={deleteRecord}
          editLink={
            <Link
              params={{ idOfProject, idOfPrototype }}
              search={(previous) => ({ ...previous, tab: previous.tab ?? "overview" })}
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
      <Tabs className="gap-3" onValueChange={handleTabChange} value={selectedTab}>
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="variants">Variants</TabsTrigger>
        </TabsList>

        <>
          <TabsContent value="overview">
            <div className="flex min-w-0 flex-col gap-6">
              <OverviewOfPrototype prototype={prototype} />
            </div>
          </TabsContent>

          <TabsContent value="variants">
            <div className="flex min-w-0 flex-col gap-6">
              <SectionsOfVariants
                idOfProject={idOfProject}
                idOfPrototype={idOfPrototype}
                isActive={selectedTab === "variants"}
              />
            </div>
          </TabsContent>
        </>
      </Tabs>
    </Page>
  );
};

const ViewOfPrototypeDetails = () => {
  const { idOfProject, idOfPrototype } = RouteOfPrototype.useParams();
  const { tab } = RouteOfPrototype.useSearch();
  const { preferences } = useApplicationPreferences();
  const storedTab = preferences.get(KEY_OF_LAST_PROTOTYPE_TAB);
  const selectedTab = tab ?? (isTabOfPrototype(storedTab) ? storedTab : "overview");
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const { data: prototype } = useSuspenseQuery(
    queriesOfPrototype.detail(idOfProject, idOfPrototype),
  );

  return (
    <PageToViewPrototypeDetails
      ancestors={createAncestorsOfPrototype(project)}
      prototype={prototype}
      tab={selectedTab}
    />
  );
};

// TanStack Router infers `loader` from the preceding `loaderDeps` declaration.
/* oxlint-disable sort-keys */
const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/")({
  component: ViewOfPrototypeDetails,
  loaderDeps: ({ search }) => ({ tab: search.tab }),
  loader: async ({ context, deps, params }) => {
    const storedTab = deps.tab
      ? null
      : await getStoredApplicationPreference<unknown>(KEY_OF_LAST_PROTOTYPE_TAB);
    const tab = deps.tab ?? (isTabOfPrototype(storedTab) ? storedTab : "overview");

    if (tab === "variants") {
      await Promise.all([
        context.queryClient.query(queriesOfVariant.list(params.idOfPrototype)),
        context.queryClient.query(queriesOfVariant.prototypeConfiguration(params.idOfPrototype)),
      ]);
    }
  },
});
/* oxlint-enable sort-keys */

export { Route };
