import { CenteredPage } from "@/components/page/centered-page";

import { EmptyForProjectIsNotFound } from "../components/empty-for-project-is-not-found";

const NotFoundPageOfProject = () => (
  <CenteredPage>
    <EmptyForProjectIsNotFound />
  </CenteredPage>
);

export { NotFoundPageOfProject };
