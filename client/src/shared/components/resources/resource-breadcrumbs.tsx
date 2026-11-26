import { IconChevronLeft } from "@tabler/icons-react";
import { Fragment, type ReactElement } from "react";

import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/shared/components/ui/breadcrumb";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { EMPTY, FIRST_INDEX, PREVIOUS_INDEX, SECOND_INDEX } from "@/shared/lib/utils";

interface ResourceAncestor {
  id: string;
  label: string;
  render: ReactElement;
}

interface PropsOfResourceBreadcrumbs {
  ancestors: readonly ResourceAncestor[];
  current: string;
}

const renderAncestor = (ancestor: ResourceAncestor, key: string) => (
  <BreadcrumbItem key={key}>
    <BreadcrumbLink className="max-w-40 truncate" render={ancestor.render}>
      {ancestor.label}
    </BreadcrumbLink>
  </BreadcrumbItem>
);

const MINIMUM_TO_COLLAPSE = 2;
const LAST_TO_COLLAPSE = -1;

const ResourceBreadcrumbs = ({ ancestors, current }: PropsOfResourceBreadcrumbs) => {
  if (ancestors.length === EMPTY) {
    return null;
  }

  const parent = ancestors[ancestors.length - PREVIOUS_INDEX];
  const hasCollapsedAncestors = ancestors.length > MINIMUM_TO_COLLAPSE;
  const collapsedAncestors = hasCollapsedAncestors
    ? ancestors.slice(SECOND_INDEX, LAST_TO_COLLAPSE)
    : [];

  return (
    <>
      <div className="min-w-0 md:hidden">
        <Button
          className="max-w-full justify-start px-0 text-muted-foreground"
          nativeButton={false}
          render={parent.render}
          size="sm"
          variant="ghost"
        >
          <IconChevronLeft aria-hidden="true" />
          <span className="max-w-[min(70vw,20rem)] truncate">{parent.label}</span>
        </Button>
      </div>

      <Breadcrumb className="hidden min-w-0 md:block">
        <BreadcrumbList className="flex-nowrap">
          {hasCollapsedAncestors ? (
            <>
              {renderAncestor(ancestors[0], "first-ancestor")}
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button aria-label="Show parent locations" size="icon-xs" variant="ghost" />
                    }
                  >
                    <BreadcrumbEllipsis />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {collapsedAncestors.map((ancestor) => (
                      <DropdownMenuItem key={ancestor.id} render={ancestor.render}>
                        {ancestor.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              {renderAncestor(parent, "parent-ancestor")}
            </>
          ) : (
            ancestors.map((ancestor, index) => (
              <Fragment key={ancestor.id}>
                {index > FIRST_INDEX ? <BreadcrumbSeparator /> : null}
                {renderAncestor(ancestor, ancestor.id)}
              </Fragment>
            ))
          )}
          <BreadcrumbSeparator />
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="max-w-[min(38vw,28rem)] truncate">{current}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
    </>
  );
};

export { ResourceBreadcrumbs };
export type { PropsOfResourceBreadcrumbs, ResourceAncestor };
