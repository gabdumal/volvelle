import { IconAlertCircle } from "@tabler/icons-react";

import { EmptyState } from "@/shared/components/feedback/empty-state";

const UnavailableAgentsState = () => (
  <EmptyState
    appearance="plain"
    description="Ludii did not report any compatible agents for this game."
    icon={<IconAlertCircle />}
    title="No compatible agents"
    tone="danger"
  />
);

export { UnavailableAgentsState };
