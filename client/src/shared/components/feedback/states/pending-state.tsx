import { type VariantProps, cva } from "class-variance-authority";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Spinner } from "@/shared/components/ui/spinner";

const variantsOfPendingState = cva("", {
  defaultVariants: {
    variant: "centered",
  },
  variants: {
    variant: {
      centered: "flex items-center justify-center",
      empty: "border border-dashed",
    },
  },
});

interface PropsOfPendingState extends VariantProps<typeof variantsOfPendingState> {
  headingLevel?: HeadingLevelOfSection;
  label?: string;
}

const PendingState = ({ headingLevel, label = "Loading", variant }: PropsOfPendingState) => {
  const className = variantsOfPendingState({ variant });
  const statusAnnouncement = (
    <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
      {label}
    </span>
  );

  return variant === "empty" ? (
    <>
      {statusAnnouncement}
      <div aria-busy="true">
        <EmptyState
          appearance="dashed"
          headingLevel={headingLevel}
          icon={<Spinner aria-hidden="true" className="size-8" />}
          title={label}
          tone="neutral"
        />
      </div>
    </>
  ) : (
    <>
      {statusAnnouncement}
      <div aria-busy="true" className={className}>
        <Spinner aria-hidden="true" className="size-8" />
      </div>
    </>
  );
};

export { PendingState };
export type { PropsOfPendingState };
