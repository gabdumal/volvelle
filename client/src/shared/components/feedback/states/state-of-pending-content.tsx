import { Spinner } from "@/shared/components/ui/spinner";

interface PropsOfStateOfPendingContent {
  label?: string;
}

const StateOfPendingContent = ({ label = "Loading…" }: PropsOfStateOfPendingContent) => {
  const statusAnnouncement = (
    <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
      {label}
    </span>
  );

  return (
    <>
      {statusAnnouncement}

      <div aria-busy="true" className="flex items-center justify-center gap-3">
        <Spinner aria-hidden="true" className="size-8" />
        <span aria-hidden="true">{label}</span>
      </div>
    </>
  );
};

export { StateOfPendingContent };
export type { PropsOfStateOfPendingContent };
