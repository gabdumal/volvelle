import type { PropsWithChildren, ReactElement } from "react";

import { EmptyState } from "@/shared/components/feedback/empty-state";

interface PropsOfEmptyDanger extends PropsWithChildren {
  description?: string;
  icon: ReactElement;
  title: string;
}

const EmptyDanger = ({ children, description, icon, title }: PropsOfEmptyDanger) => (
  <EmptyState description={description} icon={icon} title={title} variant="danger">
    {children}
  </EmptyState>
);

export { EmptyDanger };
