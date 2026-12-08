import { StateOfMissingRoute } from "@/shared/components/feedback/states/state-of-missing-route";
import { Page } from "@/shared/components/layout/page";

const NotFoundRoute = () => (
  <Page contentLayout="centered">
    <StateOfMissingRoute />
  </Page>
);

export { NotFoundRoute };
