import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Page } from "@/shared/components/layout/page";

const PendingRoute = () => (
  <Page contentLayout="centered">
    <StateOfPendingContent size="2xl" />
  </Page>
);

export { PendingRoute };
