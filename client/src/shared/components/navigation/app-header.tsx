import { Link, useLocation, useRouter, useRouterState } from "@tanstack/react-router";
import { Fragment, useEffect, useRef } from "react";

import { HistoryNavigator } from "@/shared/components/navigation/history-navigator";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/shared/components/ui/breadcrumb";
import { Separator } from "@/shared/components/ui/separator";
import { SidebarTrigger } from "@/shared/components/ui/sidebar";
import { EMPTY } from "@/shared/lib/utils";

const FIRST_BREADCRUMB_INDEX = 0;
const TAB_INDEX_OF_BREADCRUMB_SCROLL_CONTAINER = 0;
const LAST_BREADCRUMB_OFFSET = 1;
const LAST_MATCH_OFFSET = 1;

const getBreadcrumbLabel = (
  staticBreadcrumb: string | ((loaderDataParameter: unknown) => string | null) | null,
  loaderData: unknown,
): string | null => {
  if (typeof staticBreadcrumb === "string") {
    return staticBreadcrumb;
  }

  if (typeof staticBreadcrumb === "function") {
    return staticBreadcrumb(loaderData);
  }

  return null;
};

const normalizePathname = (pathname: string): string => {
  const normalizedPathname = pathname.replace(/\/+$/u, "");

  return normalizedPathname.length > EMPTY ? normalizedPathname : "/";
};

const AppHeader = () => {
  const router = useRouter();
  const location = useLocation();
  const breadcrumbs = useRouterState({
    select: (state) => {
      const { matches } = state;

      interface BreadcrumbItemOfRoute {
        id: string;
        label: string;
        match: (typeof matches)[number] | null;
      }

      const breadcrumbItems: BreadcrumbItemOfRoute[] = [];

      for (const match of matches) {
        const label = getBreadcrumbLabel(match.staticData.breadcrumb ?? null, match.loaderData);

        if (label !== null) {
          breadcrumbItems.push({ id: match.id, label, match });
        }
      }

      const { pathname } = location;
      const matchedRoutes = state.status === "idle" ? router.matchRoutes(pathname) : [];
      const lastMatchedRoute =
        matchedRoutes.length > EMPTY
          ? matchedRoutes[matchedRoutes.length - LAST_MATCH_OFFSET]
          : null;

      const matchedPathname = lastMatchedRoute?.pathname;
      const hasUnmatchedPath =
        state.status === "idle" &&
        (typeof matchedPathname === "undefined" ||
          normalizePathname(matchedPathname) !== normalizePathname(pathname));
      const hasNotFound = hasUnmatchedPath || matches.some((match) => match.status === "notFound");

      if (hasNotFound) {
        breadcrumbItems.push({
          id: "not-found",
          label: "Not found",
          match: null,
        });
      }

      return breadcrumbItems;
    },
  });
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
          tabIndex={TAB_INDEX_OF_BREADCRUMB_SCROLL_CONTAINER}
        >
          <Breadcrumb className="w-max">
            <BreadcrumbList className="w-max flex-nowrap gap-2">
              {breadcrumbs.map((breadcrumb, breadcrumbIndex) => {
                const isLast = breadcrumbIndex === breadcrumbs.length - LAST_BREADCRUMB_OFFSET;

                return (
                  <Fragment key={breadcrumb.id}>
                    {breadcrumbIndex > FIRST_BREADCRUMB_INDEX ? (
                      <BreadcrumbSeparator className="shrink-0" />
                    ) : null}
                    <BreadcrumbItem
                      className="shrink-0 whitespace-nowrap"
                      ref={isLast ? lastBreadcrumbRef : null}
                    >
                      {isLast || breadcrumb.match === null ? (
                        <BreadcrumbPage>{breadcrumb.label}</BreadcrumbPage>
                      ) : (
                        <BreadcrumbLink
                          className="whitespace-nowrap"
                          render={<Link from={breadcrumb.match.fullPath} />}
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
