import type { ReactNode } from "react";

import { IconAlertCircle } from "@tabler/icons-react";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Page } from "@/shared/components/layout/page";
import { Button } from "@/shared/components/ui/button";
import { toast } from "@/shared/components/ui/toast";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfPageForUnavailableAgents {
  breadcrumbs: ReactNode;
  onCancel: () => Promise<unknown>;
}

const PageForUnavailableAgents = ({ breadcrumbs, onCancel }: PropsOfPageForUnavailableAgents) => {
  const handleCancel = (): void => {
    onCancel().catch((error: unknown) => {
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
      breadcrumbs={breadcrumbs}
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
