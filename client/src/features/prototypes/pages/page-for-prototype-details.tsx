import type { ReactNode } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";

import type { TabOfPrototype } from "@/features/prototypes/preferences/preference-for-prototype-tab";

import { useDeleteMutationOfPrototype } from "@/features/prototypes/api/mutations-of-prototype";
import { queriesOfPrototype } from "@/features/prototypes/api/queries-of-prototype";
import { ContentOfPrototypeOverview } from "@/features/prototypes/components/content-of-prototype-overview";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/definition-of-prototype";
import { usePrototypeTabPreference } from "@/features/prototypes/hooks/use-prototype-tab-preference";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { PageForResourceDetails } from "@/shared/components/resources/page-for-resource-details";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

interface PropsOfPageForPrototypeDetails {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  renderVariantsContent: (isActive: boolean) => ReactNode;
  tab?: TabOfPrototype;
}

const PageForPrototypeDetails = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  renderVariantsContent,
  tab,
}: PropsOfPageForPrototypeDetails) => {
  const navigate = useNavigate({ from: "/projects/$idOfProject/prototypes/$idOfPrototype" });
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
    <PageForResourceDetails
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
          {renderVariantsContent(selectedTab === "variants")}
        </TabsContent>
      </Tabs>
    </PageForResourceDetails>
  );
};

export { PageForPrototypeDetails };
export type { PropsOfPageForPrototypeDetails };
