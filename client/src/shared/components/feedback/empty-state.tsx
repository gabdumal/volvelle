import type { PropsWithChildren, ReactNode } from "react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

const EMPTY_STATE_VARIANTS = {
  danger: {
    media: "bg-destructive/10 text-destructive",
    root: "border border-destructive/20",
    title: "text-destructive",
  },
  dashed: {
    media: "bg-primary/10 text-primary",
    root: "border border-dashed",
    title: "",
  },
  search: {
    media: "",
    root: "border border-dashed",
    title: "",
  },
} as const;

type EmptyStateVariant = keyof typeof EMPTY_STATE_VARIANTS;

interface PropsOfEmptyState extends PropsWithChildren {
  action?: ReactNode;
  description?: ReactNode;
  icon: ReactNode;
  title: ReactNode;
  variant?: EmptyStateVariant;
}

const EmptyState = ({
  action,
  children,
  description,
  icon,
  title,
  variant = "dashed",
}: PropsOfEmptyState) => {
  const styles = EMPTY_STATE_VARIANTS[variant];
  const content = children ?? action;

  return (
    <Empty className={styles.root}>
      <EmptyHeader>
        <EmptyMedia className={styles.media} variant="icon">
          {icon}
        </EmptyMedia>
        <EmptyTitle className={styles.title}>{title}</EmptyTitle>
        {typeof description === "undefined" ? null : (
          <EmptyDescription>{description}</EmptyDescription>
        )}
      </EmptyHeader>
      {typeof content === "undefined" ? null : <EmptyContent>{content}</EmptyContent>}
    </Empty>
  );
};

export { EmptyState };
export type { EmptyStateVariant, PropsOfEmptyState };
