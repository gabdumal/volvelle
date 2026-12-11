import { Spinner } from "@/shared/components/ui/spinner";

interface PropsOfStateOfPendingContent {
  label?: string | null;
}

const StateOfPendingContent = ({ label = null }: PropsOfStateOfPendingContent) => (
  <div className="flex w-full">
    <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
      {label === null ? "Loading…" : label}
    </span>

    <div aria-busy="true" className="flex items-center justify-center gap-3">
      <Spinner aria-hidden="true" className="size-8" />
      {label === null ? null : <span aria-hidden="true">{label}</span>}
    </div>
  </div>
);

export { StateOfPendingContent };
export type { PropsOfStateOfPendingContent };
