import { CenteredPage } from "@/shared/components/layout/centered-page";
import { Spinner } from "@/shared/components/ui/spinner";

const PageForPending = () => (
  <CenteredPage>
    <div>
      <Spinner />
    </div>
  </CenteredPage>
);

export { PageForPending };
