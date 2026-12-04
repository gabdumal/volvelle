import type { ReactNode } from "react";

import { Link, useNavigate } from "@tanstack/react-router";

import type { TabOfPrototype } from "@/features/prototypes/preferences/preference-for-prototype-tab";
import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import { useDeleteMutationOfPrototype } from "@/features/prototypes/data-access/mutations-of-prototype";
import { usePrototypeTabPreference } from "@/features/prototypes/hooks/use-prototype-tab-preference";
import { ContentOfPrototypeOverview } from "@/features/prototypes/views/content-of-prototype-overview";
import { Page } from "@/shared/components/layout/page";
import { ActionsForResourceDetail } from "@/shared/components/resources/actions-for-resource-detail";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

interface PropsOfPageForPrototypeDetails {
  ancestors: readonly AncestorOfResource[];
  prototype: DtoOfPrototype;
  renderVariantsContent: (isActive: boolean) => ReactNode;
  tab?: TabOfPrototype;
}

const PageForPrototypeDetails = ({
  ancestors,
  prototype,
  renderVariantsContent,
  tab,
}: PropsOfPageForPrototypeDetails) => {
  const { idOfProject } = prototype;
  const idOfPrototype = prototype.id;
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
          {renderVariantsContent(selectedTab === "variants")}
        </TabsContent>
      </Tabs>
    </Page>
  );
};

export { PageForPrototypeDetails };
export type { PropsOfPageForPrototypeDetails };
