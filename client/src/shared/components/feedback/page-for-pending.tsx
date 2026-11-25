import { CenteredPage } from "@/shared/components/layout/centered-page";
import { Spinner } from "@/shared/components/ui/spinner";

const PageForPending = () => (
  <CenteredPage>
    <div>
      <Spinner className="size-8" />
    </div>
  </CenteredPage>
);

export { PageForPending };
