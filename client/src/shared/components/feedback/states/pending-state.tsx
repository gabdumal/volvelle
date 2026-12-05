import { type VariantProps, cva } from "class-variance-authority";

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
  label?: string;
}

const PendingState = ({ label = "Loading", variant }: PropsOfPendingState) => {
  const className = variantsOfPendingState({ variant });
  const content = (
    <>
      <Spinner className="size-8" />
      <span className="sr-only">{label}</span>
    </>
  );
  const accessibilityProps = {
    "aria-label": label,
    "aria-live": "polite" as const,
    role: "status" as const,
  };

  return variant === "empty" ? (
    <EmptyState
      appearance="dashed"
      icon={<Spinner className="size-8" />}
      title={label}
      tone="neutral"
    />
  ) : (
    <div className={className} {...accessibilityProps}>
      {content}
    </div>
  );
};

export { PendingState };
export type { PropsOfPendingState };
