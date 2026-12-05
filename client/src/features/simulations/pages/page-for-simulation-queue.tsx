import { SectionOfSimulationQueue } from "@/features/simulations/views/section-of-simulation-queue";
import { Page } from "@/shared/components/layout/page";

const PageForSimulationQueue = () => (
  <Page
    subtitle="Simulations execute in FIFO order. One simulation runs at a time, while its trials use the
      available worker pool."
    title="Simulations"
    width="full"
  >
    <SectionOfSimulationQueue />
  </Page>
);

export { PageForSimulationQueue };
