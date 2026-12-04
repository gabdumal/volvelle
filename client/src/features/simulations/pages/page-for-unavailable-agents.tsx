import { IconAlertCircle } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { Button } from "@/shared/components/ui/button";
import { toast } from "@/shared/components/ui/toast";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfPageForUnavailableAgents {
  ancestors: readonly AncestorOfResource[];
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
}

const PageForUnavailableAgents = ({
  ancestors,
  idOfProject,
  idOfPrototype,
  idOfVariant,
}: PropsOfPageForUnavailableAgents) => {
  const navigate = useNavigate({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create",
  });

  const handleCancel = (): void => {
    navigate({
      params: { idOfProject, idOfPrototype, idOfVariant },
      to: "/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant",
    }).catch((error: unknown) => {
      toast.add({
        description: getMessageOfError(error, "The page could not be closed. Please try again."),
        title: "Navigation failed",
        type: "error",
      });
    });
  };

  return (
    <Page
      actions={
        <Button onClick={handleCancel} type="button" variant="outline">
          Back to variant
        </Button>
      }
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Create simulation" />}
      title="Create simulation"
    >
      <EmptyState
        description="Ludii did not report any compatible agents for this game."
        icon={<IconAlertCircle />}
        title="No compatible agents"
        variant="danger"
      />
    </Page>
  );
};

export { PageForUnavailableAgents };
