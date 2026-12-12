import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";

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
    VariantProps<typeof variantsOfSpinnerOfStateOfPendingContent>,
    VariantProps<typeof variantsOfStateOfPendingContent> {
  className?: string;
  label?: string | null;
}

const StateOfPendingContent = ({
  className,
  label = null,
  size,
  tone,
}: PropsOfStateOfPendingContent) => (
  <div className={cn(variantsOfStateOfPendingContent({ tone }), className)}>
    <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
      {label === null ? "Loading…" : label}
    </span>

    <div aria-busy="true">
      <Spinner aria-hidden="true" className={variantsOfSpinnerOfStateOfPendingContent({ size })} />

      {label === null ? null : (
        <span aria-hidden="true" className={variantsOfLabelOfStateOfPendingContent({ size })}>
          {label}
        </span>
      )}
    </div>
  </div>
);

export { StateOfPendingContent };
export type { PropsOfStateOfPendingContent };
