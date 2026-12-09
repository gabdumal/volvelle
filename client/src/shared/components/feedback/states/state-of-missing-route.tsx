import { IconCompass, IconHome } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";

const Illustration = () => (
  <div
    aria-hidden="true"
    className="relative flex size-28 items-center justify-center rounded-2xl bg-muted"
  >
    <IconCompass className="size-14 text-muted-foreground" stroke={1.5} />
    <Badge className="absolute -top-2 -right-2 bg-background" variant="outline">
      404
    </Badge>
  </div>
);

const Message = () => (
  <div className="space-y-2">
    <p className="text-sm font-medium tracking-widest text-muted-foreground uppercase">
      Page not found
    </p>
    <h1 className="heading-1">We couldn&apos;t find that page</h1>
    <p className="mx-auto max-w-md text-muted-foreground">
      The address may be incorrect, or the page you&apos;re looking for may have moved.
    </p>
  </div>
);

const StateOfMissingRoute = () => (
  <>
    <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
      Page not found. We couldn&apos;t find that page. The address may be incorrect, or the page
      you&apos;re looking for may have moved.
    </span>
    <Illustration />
    <Message />

    <ContainerOfPills>
      <Button nativeButton={false} render={<Link to="/" />}>
        <IconHome aria-hidden="true" className="size-4" />
        Return to overview
      </Button>
    </ContainerOfPills>
  </>
);

export { StateOfMissingRoute };
