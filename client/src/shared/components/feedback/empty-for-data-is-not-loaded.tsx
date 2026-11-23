import type { ReactNode } from "react";

import { IconZoomCancel } from "@tabler/icons-react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

interface PropsOfEmptyForDataIsNotLoaded {
  content?: ReactNode;
  description: string;
  title: string;
}

const EmptyForDataIsNotLoaded = ({
  content,
  description,
  title,
}: PropsOfEmptyForDataIsNotLoaded) => (
  <Empty className="border border-destructive/20 bg-destructive/5">
    <EmptyHeader>
      <EmptyMedia className="bg-destructive/10 text-destructive" variant="icon">
        <IconZoomCancel />
      </EmptyMedia>
      <EmptyTitle>{title}</EmptyTitle>
      <EmptyDescription>{description}</EmptyDescription>
    </EmptyHeader>
    {typeof content === "undefined" ? null : <EmptyContent>{content}</EmptyContent>}
  </Empty>
);

export { EmptyForDataIsNotLoaded };
export type { PropsOfEmptyForDataIsNotLoaded };
