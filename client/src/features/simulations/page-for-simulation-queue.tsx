import { SectionOfSimulationQueue } from "@/features/simulations/components/section-of-simulation-queue";
import { Page } from "@/shared/components/layout/page";

const PageForSimulationQueue = () => (
  <Page
    subtitle="Monitor the global FIFO execution queue, active workers, and simulation progress."
    title="Simulations"
    width="full"
  >
    <SectionOfSimulationQueue />
  </Page>
);

export { PageForSimulationQueue };
