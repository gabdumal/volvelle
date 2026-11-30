import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";

import { EmptyStateForUnknownError } from "./empty-state-for-unknown-error";

interface PropsOfPageForUnknownError {
  error: unknown;
}

const PageForUnknownError = ({ error }: PropsOfPageForUnknownError) => (
  <PageWithCenteredContent>
    <div>
      <EmptyStateForUnknownError error={error} />
    </div>
  </PageWithCenteredContent>
);

export { PageForUnknownError };
export type { PropsOfPageForUnknownError };
