import type { PropsWithChildren, ReactElement } from "react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfEmptyDanger extends PropsWithChildren {
  description?: string;
  icon: ReactElement;
  title: string;
}

const EmptyDanger = ({ children, description, icon, title }: PropsOfEmptyDanger) => (
  <Empty className="border border-destructive/20">
    <EmptyHeader>
      <EmptyMedia className="bg-destructive/10 text-destructive" variant="icon">
        {icon}
      </EmptyMedia>
      <EmptyTitle className="text-destructive">{title}</EmptyTitle>
      {typeof description === "string" && description.length > EMPTY ? (
        <EmptyDescription>{description}</EmptyDescription>
      ) : null}
    </EmptyHeader>
    {typeof children === "undefined" ? null : <EmptyContent>{children}</EmptyContent>}
  </Empty>
);

export { EmptyDanger };
