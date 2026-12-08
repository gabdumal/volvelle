import { Link, createFileRoute } from "@tanstack/react-router";

import { Page } from "@/shared/components/layout/page";
import { Button } from "@/shared/components/ui/button";

const PageToViewOverview = () => (
  <Page subtitle="A simple starting point for your workspace." title="Overview">
    <nav aria-label="Workspace destinations">
      <ul className="flex flex-col items-start gap-3">
        <li>
          <Button nativeButton={false} render={<Link to="/projects" />} variant="link">
            Projects
          </Button>
        </li>
        <li>
          <Button nativeButton={false} render={<Link to="/simulations/queue" />} variant="link">
            Simulation queue
          </Button>
        </li>
      </ul>
    </nav>
  </Page>
);

const Route = createFileRoute("/")({ component: PageToViewOverview });

export { Route };
