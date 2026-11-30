import { IconCompass, IconHome } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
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

const PageForNotFound = () => (
  <PageWithCenteredContent>
    <Illustration />
    <Message />
    <ContainerOfButtons>
      <Button nativeButton={false} render={<Link to="/" />}>
        <IconHome className="size-4" />
        Return to overview
      </Button>
    </ContainerOfButtons>
  </PageWithCenteredContent>
);

export { PageForNotFound };
