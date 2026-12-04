import { Spinner } from "@/shared/components/ui/spinner";

interface PropsOfPendingState {
  label?: string;
}

const PendingState = ({ label = "Loading" }: PropsOfPendingState) => (
  <div
    aria-label={label}
    aria-live="polite"
    className="flex items-center justify-center"
    role="status"
  >
    <Spinner className="size-8" />
    <span className="sr-only">{label}</span>
  </div>
);

export { PendingState };
export type { PropsOfPendingState };
