import type { PropsWithChildren } from "react";

import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";

import { ScreenReaderAnnouncement } from "@/shared/components/screen-reader-announcement";
import { Spinner } from "@/shared/components/ui/spinner";

const variantsOfStateOfPendingContent = cva("flex", {
  defaultVariants: {
    tone: "default",
  },
  variants: {
    tone: {
      default: "",
      muted: "text-muted-foreground",
    },
  },
});

const variantsOfSpinnerOfStateOfPendingContent = cva("inline", {
  defaultVariants: {
    size: "base",
  },
  variants: {
    size: {
      "2xl": "mb-2.5 size-8",
      base: "mb-0.75 size-5.5",
      sm: "mb-0.5 size-4.5",
    },
  },
});

const variantsOfLabelOfStateOfPendingContent = cva("inline", {
  defaultVariants: {
    size: "base",
  },
  variants: {
    size: {
      "2xl": "ms-2.5 text-2xl",
      base: "ms-2.5 text-base",
      sm: "ms-2 text-sm",
    },
  },
});

interface PropsOfStateOfPendingContent
  extends
    PropsWithChildren,
    VariantProps<typeof variantsOfSpinnerOfStateOfPendingContent>,
    VariantProps<typeof variantsOfStateOfPendingContent> {
  className?: string;
  label?: string | null;
}

const StateOfPendingContent = ({
  children = null,
  className,
  label = null,
  size,
  tone,
}: PropsOfStateOfPendingContent) => {
  const content = children ?? (
    <>
      <Spinner aria-hidden="true" className={variantsOfSpinnerOfStateOfPendingContent({ size })} />
      {label === null ? null : (
        <span aria-hidden="true" className={variantsOfLabelOfStateOfPendingContent({ size })}>
          {label}
        </span>
      )}
    </>
  );

  return (
    <div className={cn(variantsOfStateOfPendingContent({ tone }), className)}>
      <ScreenReaderAnnouncement>{label === null ? "Loading…" : label}</ScreenReaderAnnouncement>

      <div aria-busy="true" className={children === null ? "" : "w-full"}>
        <div aria-hidden="true">{content}</div>
      </div>
    </div>
  );
};

export { StateOfPendingContent };
export type { PropsOfStateOfPendingContent };
