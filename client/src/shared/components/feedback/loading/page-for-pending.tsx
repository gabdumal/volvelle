import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { Spinner } from "@/shared/components/ui/spinner";

const PageForPending = () => (
  <PageWithCenteredContent>
    <div>
      <Spinner className="size-8" />
    </div>
  </PageWithCenteredContent>
);

export { PageForPending };
