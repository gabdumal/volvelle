import type { ReactNode } from "react";

import { IconZoomCancel } from "@tabler/icons-react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

interface PropsOfNotLoaded {
  content: ReactNode;
  description: string;
  title: string;
}

const NotLoaded = ({ content, description, title }: PropsOfNotLoaded) => (
  <Empty className="border border-destructive/20 bg-destructive/5">
    <EmptyHeader>
      <EmptyMedia className="bg-destructive/10 text-destructive" variant="icon">
        <IconZoomCancel />
      </EmptyMedia>
      <EmptyTitle>{title}</EmptyTitle>
      <EmptyDescription>{description}</EmptyDescription>
    </EmptyHeader>
    <EmptyContent>{content}</EmptyContent>
  </Empty>
);

export type { PropsOfNotLoaded };
export { NotLoaded };
