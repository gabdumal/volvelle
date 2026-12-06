import { StateOfMissingRoute } from "@/shared/components/feedback/states/state-of-missing-route";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";

const NotFoundRoute = () => (
  <PageWithCenteredContent>
    <StateOfMissingRoute />
  </PageWithCenteredContent>
);

export { NotFoundRoute };
