import { type ErrorComponentProps, Link } from "@tanstack/react-router";

import { StateOfUnexpectedError } from "@/shared/components/feedback/states/state-of-unexpected-error";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";

const ErrorRoute = ({ error }: ErrorComponentProps) => (
  <PageWithCenteredContent>
    <StateOfUnexpectedError
      error={error}
      returnToParent={{
        nameOfParent: "overview",
        renderLinkToParent: <Link to="/" />,
      }}
    />
  </PageWithCenteredContent>
);

export { ErrorRoute };
