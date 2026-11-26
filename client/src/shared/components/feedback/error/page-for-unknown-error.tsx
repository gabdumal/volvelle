import { CenteredPage } from "@/shared/components/layout/centered-page";

import { EmptyForUnknownError } from "./empty-for-unknown-error";

interface PropsOfPageForUnknownError {
  error: unknown;
}

const PageForUnknownError = ({ error }: PropsOfPageForUnknownError) => (
  <CenteredPage>
    <div>
      <EmptyForUnknownError error={error} />
    </div>
  </CenteredPage>
);

export { PageForUnknownError };
export type { PropsOfPageForUnknownError };
