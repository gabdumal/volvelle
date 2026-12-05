import { type ErrorComponentProps, Link } from "@tanstack/react-router";

import { UnexpectedErrorState } from "@/shared/components/feedback/states/unexpected-error-state";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";

const ErrorRoute = ({ error }: ErrorComponentProps) => (
  <PageWithCenteredContent>
    <UnexpectedErrorState
      error={error}
      returnToParent={{
        nameOfParent: "overview",
        renderLinkToParent: <Link to="/" />,
      }}
    />
  </PageWithCenteredContent>
);

export { ErrorRoute };
