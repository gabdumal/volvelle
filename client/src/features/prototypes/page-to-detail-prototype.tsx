import { IconGitBranch } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { Route as PrototypeRoute } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { EmptyDashed } from "@/shared/components/feedback/empty-dashed";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import { ResourceBreadcrumbs } from "@/shared/components/resources/resource-breadcrumbs";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import {
  type PrototypeTab,
  getLastSelectedPrototypeTab,
  saveLastSelectedPrototypeTab,
} from "@/shared/lib/prototype-tab-preference";
import { EMPTY } from "@/shared/lib/utils";

const PageToDetailPrototype = () => {
  const { idOfProject, idOfPrototype } = PrototypeRoute.useParams();
  const { tab } = PrototypeRoute.useSearch();
  const navigate = useNavigate({ from: "/projects/$idOfProject/prototypes/$idOfPrototype" });
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const { data: prototype } = useSuspenseQuery(
    queriesOfPrototype.detail(idOfProject, idOfPrototype),
  );
  const selectedTab: PrototypeTab = tab ?? getLastSelectedPrototypeTab() ?? "overview";

  useEffect(() => {
    if (typeof tab !== "undefined") {
      saveLastSelectedPrototypeTab(tab);
      return;
    }

    navigate({
      replace: true,
      search: (previous) => ({ ...previous, tab: selectedTab }),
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
    }).catch(() => {
      // The selected tab remains represented by the last committed route state.
    });
  };

  return (
    <Page
      breadcrumbs={
        <ResourceBreadcrumbs
          ancestors={[
            { id: "projects", label: "Projects", render: <Link to="/projects" /> },
            {
              id: `project-${project.id}`,
              label: project.name,
              render: <Link params={{ idOfProject }} to="/projects/$idOfProject" />,
            },
          ]}
          current={prototype.name}
        />
      }
      subtitle="Prototype"
      title={prototype.name}
      width="full"
    >
      <Tabs className="min-w-0" onValueChange={handleTabChange} value={selectedTab}>
        <TabsList className="max-w-full overflow-x-auto" variant="line">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="variants">Variants</TabsTrigger>
        </TabsList>
        <TabsContent className="pt-3" value="overview">
          <div className="flex min-w-0 flex-col gap-4">
            {prototype.notes.length > EMPTY ? (
              <Section title="Notes">
                <p className="text-sm whitespace-pre-wrap text-muted-foreground">
                  {prototype.notes}
                </p>
              </Section>
            ) : null}
            <Section title="Ludii description">
              <pre className="max-h-[min(65vh,48rem)] overflow-auto rounded-2xl border bg-muted/30 p-4 text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap">
                {prototype.content}
              </pre>
            </Section>
          </div>
        </TabsContent>
        <TabsContent className="pt-3" value="variants">
          <EmptyDashed
            description="Variants generated from the possible rule-option combinations will appear here."
            icon={<IconGitBranch />}
            title="No variants to show yet"
          />
        </TabsContent>
      </Tabs>
    </Page>
  );
};

export { PageToDetailPrototype };
