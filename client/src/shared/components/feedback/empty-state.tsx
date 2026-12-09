import type { PropsWithChildren, ReactNode } from "react";

import { cn } from "cn";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

const APPEARANCES_OF_EMPTY_STATE = {
  dashed: "border border-dashed",
  plain: "",
} as const;

const TONES_OF_EMPTY_STATE = {
  danger: {
    media: "bg-destructive/10 text-destructive",
    root: "border border-destructive/20",
    title: "text-destructive",
  },
  neutral: {
    media: "",
    root: "",
    title: "",
  },
  primary: {
    media: "bg-primary/10 text-primary",
    root: "",
    title: "",
  },
} as const;

type AppearanceOfEmptyState = keyof typeof APPEARANCES_OF_EMPTY_STATE;
type ToneOfEmptyState = keyof typeof TONES_OF_EMPTY_STATE;

interface PropsOfEmptyState extends PropsWithChildren {
  appearance?: AppearanceOfEmptyState;
  description?: ReactNode;
  headingLevel?: HeadingLevelOfSection;
  icon: ReactNode;
  title: ReactNode;
  tone?: ToneOfEmptyState;
}

const EmptyState = ({
  appearance = "dashed",
  children,
  description,
  headingLevel = "h2",
  icon,
  title,
  tone = "primary",
}: PropsOfEmptyState) => {
  const styles = TONES_OF_EMPTY_STATE[tone];

  return (
    <Empty className={cn(APPEARANCES_OF_EMPTY_STATE[appearance], styles.root)}>
      <EmptyHeader>
        <EmptyMedia className={styles.media} variant="icon">
          {icon}
        </EmptyMedia>

        <EmptyTitle className={styles.title} level={headingLevel}>
          {title}
        </EmptyTitle>

        {typeof description === "undefined" ? null : (
          <EmptyDescription>{description}</EmptyDescription>
        )}
      </EmptyHeader>

      {typeof children === "undefined" ? null : <EmptyContent>{children}</EmptyContent>}
    </Empty>
  );
};

export { EmptyState };
export type { AppearanceOfEmptyState, ToneOfEmptyState, PropsOfEmptyState };
