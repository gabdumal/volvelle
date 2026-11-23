import { IconCompass, IconHome } from "@tabler/icons-react";
import { cn } from "cn";
import { Link } from "react-router";

import { Page } from "@/components/page/page";
import { Button } from "@/components/ui/button";

const Illustration = () => (
  <div
    aria-hidden="true"
    className="relative flex size-28 items-center justify-center rounded-2xl bg-muted"
  >
    <IconCompass className="size-14 text-muted-foreground" stroke={1.5} />

    <span className="absolute -top-2 -right-2 rounded-md border bg-background px-2 py-1 text-xs font-semibold text-muted-foreground">
      404
    </span>
  </div>
);

const Message = () => (
  <div className="space-y-2">
    <p className="text-sm font-medium tracking-widest text-muted-foreground uppercase">
      Page not found
    </p>

    <h1 className="text-3xl font-semibold tracking-tight">We couldn&apos;t find that page</h1>

    <p className="mx-auto max-w-md text-muted-foreground">
      The address may be incorrect, or the page you&apos;re looking for may have moved.
    </p>
  </div>
);

const ReturnButton = () => (
  <Button nativeButton={false} render={<Link to="/" />}>
    <IconHome className="size-4" />
    Return to overview
  </Button>
);

const NotFoundPage = () => (
  <Page>
    <div
      className={cn(
        "flex grow flex-col items-center justify-center gap-3 text-center",
        "@2xl/page:-mt-17",
      )}
    >
      <Illustration />
      <Message />
      <ReturnButton />
    </div>
  </Page>
);

export { NotFoundPage };
