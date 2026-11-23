/* oxlint-disable no-magic-numbers */

import { Fragment, useEffect, useRef } from "react";
import { Link, useLocation, useMatches } from "react-router";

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

import { HistoryNavigator } from "./history-navigator";

interface BreadcrumbHandle {
  breadcrumb: BreadcrumbResolver | string;
}

type BreadcrumbResolver = (match: RouteMatch) => string;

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
  const location = useLocation();
  const lastBreadcrumbRef = useRef<HTMLLIElement>(null);
  const previousPathnameRef = useRef(location.pathname);

  useEffect(() => {
    if (previousPathnameRef.current === location.pathname) {
      return;
    }

    previousPathnameRef.current = location.pathname;
    lastBreadcrumbRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "end",
    });
  }, [location.pathname]);

  const breadcrumbs = matches.flatMap((match) => {
    if (!isBreadcrumbHandle(match.handle)) {
      return [];
    }

    const { breadcrumb } = match.handle;

    const label = typeof breadcrumb === "function" ? breadcrumb(match) : breadcrumb;

    return [
      {
        id: match.id,
        label,
        pathname: match.pathname,
      },
    ];
  });

  return (
    <header className="flex h-12 w-full min-w-0 shrink-0 items-center gap-2 transition-[width,height] ease-linear">
      <div className="flex w-full min-w-0 items-stretch gap-2 px-4">
        <div className="mr-2 -ml-1 flex shrink-0 items-center gap-2">
          <SidebarTrigger />
          <HistoryNavigator />
        </div>

        <Separator
          className="mr-2 shrink-0 data-[orientation=vertical]:h-4 data-[orientation=vertical]:self-center"
          orientation="vertical"
        />

        <div
          className="flex min-w-0 flex-1 scrollbar-thin items-center overflow-x-auto overflow-y-hidden overscroll-x-contain"
          tabIndex={0}
        >
          <Breadcrumb className="w-max">
            <BreadcrumbList className="w-max flex-nowrap gap-2">
              {breadcrumbs.map((breadcrumb, index) => {
                const isLast = index === breadcrumbs.length - 1;

                return (
                  <Fragment key={breadcrumb.id}>
                    {index > 0 && <BreadcrumbSeparator className="shrink-0" />}
                    <BreadcrumbItem
                      className="shrink-0 whitespace-nowrap"
                      ref={isLast ? lastBreadcrumbRef : null}
                    >
                      {isLast ? (
                        <BreadcrumbPage>{breadcrumb.label}</BreadcrumbPage>
                      ) : (
                        <BreadcrumbLink
                          className="whitespace-nowrap"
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
      </div>
    </header>
  );
};

export { AppHeader };
