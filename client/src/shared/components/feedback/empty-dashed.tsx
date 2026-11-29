import type { ReactElement } from "react";

import { EmptyState } from "@/shared/components/feedback/empty-state";

interface PropsOfEmptyDashed {
  action?: ReactElement;
  description?: string;
  icon: ReactElement;
  title: string;
}

const EmptyDashed = ({ action, description, icon, title }: PropsOfEmptyDashed) => (
  <EmptyState action={action} description={description} icon={icon} title={title} />
);

export { EmptyDashed };
