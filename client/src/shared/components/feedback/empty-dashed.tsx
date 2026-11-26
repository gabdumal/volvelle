import type { ReactElement } from "react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfEmptyDashed {
  action?: ReactElement;
  description?: string;
  icon: ReactElement;
  title: string;
}

const EmptyDashed = ({ action, description, icon, title }: PropsOfEmptyDashed) => (
  <Empty className="border border-dashed">
    <EmptyHeader>
      <EmptyMedia className="bg-primary/10 text-primary" variant="icon">
        {icon}
      </EmptyMedia>
      <EmptyTitle>{title}</EmptyTitle>
      {typeof description === "string" && description.length > EMPTY ? (
        <EmptyDescription>{description}</EmptyDescription>
      ) : null}
    </EmptyHeader>
    {typeof action === "undefined" ? null : <EmptyContent>{action}</EmptyContent>}
  </Empty>
);

export { EmptyDashed };
