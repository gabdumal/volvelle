import type { PropsWithChildren, ReactNode } from "react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

const VARIANTS_OF_EMPTY_STATE = {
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

type VariantOfEmptyState = keyof typeof VARIANTS_OF_EMPTY_STATE;

interface PropsOfEmptyState extends PropsWithChildren {
  action?: ReactNode;
  description?: ReactNode;
  icon: ReactNode;
  title: ReactNode;
  variant?: VariantOfEmptyState;
}

const EmptyState = ({
  action,
  children,
  description,
  icon,
  title,
  variant = "dashed",
}: PropsOfEmptyState) => {
  const styles = VARIANTS_OF_EMPTY_STATE[variant];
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
export type { VariantOfEmptyState, PropsOfEmptyState };
