import { IconAlertTriangle } from "@tabler/icons-react";

import { EmptyDanger } from "@/shared/components/feedback/empty-danger";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfEmptyForUnknownError {
  error: unknown;
}

const EmptyForUnknownError = ({ error }: PropsOfEmptyForUnknownError) => (
  <EmptyDanger
    description="An unexpected error prevented this page from being displayed."
    icon={<IconAlertTriangle />}
    title="Something went wrong"
  >
    <pre className="w-full rounded-xl bg-muted p-2 text-left text-xs wrap-anywhere whitespace-pre-wrap text-muted-foreground">
      {getMessageOfError(error, "The route did not provide an error message.")}
    </pre>
  </EmptyDanger>
);

export { EmptyForUnknownError };
export type { PropsOfEmptyForUnknownError };
