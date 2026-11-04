/* eslint-disable @typescript-eslint/no-magic-numbers */
import { Fragment } from "react";
import { Link, useMatches } from "react-router";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";

// Routes can provide either a static breadcrumb or a dynamic one.
interface BreadcrumbHandle {
  breadcrumb: BreadcrumbResolver | string;
}

type BreadcrumbResolver = (match: RouteMatch) => string;

// Derive the match type from React Router.
type RouteMatch = ReturnType<typeof useMatches>[number];

const isBreadcrumbHandle = (value: unknown): value is BreadcrumbHandle => {
  if (typeof value !== "object" || value === null || !("breadcrumb" in value)) {
    return false;
  }

  const { breadcrumb } = value;

  return typeof breadcrumb === "string" || typeof breadcrumb === "function";
};

const AppHeader = () => {
  const matches = useMatches();

  const breadcrumbs = matches.flatMap((match) => {
    if (!isBreadcrumbHandle(match.handle)) {
      return [];
    }

    const { breadcrumb } = match.handle;

    const label =
      typeof breadcrumb === "function" ? breadcrumb(match) : breadcrumb;

    return [
      {
        id: match.id,
        label,
        pathname: match.pathname,
      },
    ];
  });

  return (
    <header className="flex h-17 shrink-0 items-center gap-2 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
      <div className="flex items-center gap-2 px-4">
        <SidebarTrigger className="-ml-1" />

        <Separator
          className="mr-2 data-[orientation=vertical]:h-4 data-[orientation=vertical]:self-center"
          orientation="vertical"
        />

        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="flex-nowrap gap-2">
            {breadcrumbs.map((breadcrumb, index) => {
              const isLast = index === breadcrumbs.length - 1;

              return (
                <Fragment key={breadcrumb.id}>
                  {index > 0 && <BreadcrumbSeparator />}

                  <BreadcrumbItem className="min-w-0">
                    {isLast ? (
                      <BreadcrumbPage className="max-w-[min(24rem,45vw)] truncate">
                        {breadcrumb.label}
                      </BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink
                        className="max-w-[min(12rem,25vw)] truncate"
                        render={<Link to={breadcrumb.pathname} />}
                      >
                        {breadcrumb.label}
                      </BreadcrumbLink>
                    )}
                  </BreadcrumbItem>
                </Fragment>
              );
            })}
          </BreadcrumbList>
        </Breadcrumb>
      </div>
    </header>
  );
};

export { AppHeader };
