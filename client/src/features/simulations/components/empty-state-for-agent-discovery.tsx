import type { PropsWithChildren } from "react";

import { IconLoader } from "@tabler/icons-react";

import { EmptyState } from "@/shared/components/feedback/empty-state";

const EmptyStateForAgentDiscovery = ({ children }: PropsWithChildren) => (
  <EmptyState
    description="Ludii is checking which registered agents support this game."
    icon={<IconLoader aria-hidden="true" className="animate-spin" />}
    title="Discovering compatible agents"
  >
    {children}
  </EmptyState>
);

export { EmptyStateForAgentDiscovery };
