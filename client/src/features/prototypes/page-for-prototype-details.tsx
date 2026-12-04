import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";

import type { TabOfPrototype } from "@/features/prototypes/preferences/preference-for-prototype-tab";

import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { useDeleteMutationOfPrototype } from "@/features/prototypes/api/mutations-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/api/queries-of-prototype";
import { ContentOfPrototypeOverview } from "@/features/prototypes/components/content-of-prototype-overview";
import { ContentOfPrototypeVariants } from "@/features/prototypes/components/content-of-prototype-variants";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/definition-of-prototype";
import { usePrototypeTabPreference } from "@/features/prototypes/hooks/use-prototype-tab-preference";
import { BreadcrumbsOfPrototype } from "@/features/prototypes/navigation/breadcrumbs-of-prototype";
import { Page } from "@/shared/components/layout/page";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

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
      breadcrumbs={<BreadcrumbsOfPrototype current={prototype.name} project={project} />}
      title={prototype.name}
      width="full"
    >
      <Tabs className="min-w-0" onValueChange={handleTabChange} value={selectedTab}>
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="variants">Variants</TabsTrigger>
        </TabsList>
        <TabsContent className="pt-3" value="overview">
          <ContentOfPrototypeOverview prototype={prototype} />
        </TabsContent>
        <TabsContent className="pt-3" value="variants">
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

export { PageForPrototypeDetails };
export type { PropsOfPageForPrototypeDetails };
