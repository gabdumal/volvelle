import { type ErrorComponentProps, Link } from "@tanstack/react-router";

import { StateOfUnexpectedError } from "@/shared/components/feedback/states/state-of-unexpected-error";
import { Page } from "@/shared/components/layout/page";

const ErrorRoute = ({ error }: ErrorComponentProps) => (
  <Page contentLayout="centered">
    <StateOfUnexpectedError
      error={error}
      returnToParent={{
        nameOfParent: "overview",
        renderLinkToParent: <Link to="/" />,
      }}
    />
  </Page>
);

export { ErrorRoute };
