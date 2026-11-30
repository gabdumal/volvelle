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
import {
  EMPTY,
  INDEX_OF_FIRST,
  INDEX_OF_SECOND,
  OFFSET_FOR_PREVIOUS_INDEX,
} from "@/shared/lib/utils";

interface AncestorOfResource {
  id: string;
  label: string;
  render: ReactElement;
}

interface PropsOfBreadcrumbsOfResource {
  ancestors: readonly AncestorOfResource[];
  current: string;
}

const renderAncestor = (ancestor: AncestorOfResource, key: string) => (
  <BreadcrumbItem key={key}>
    <BreadcrumbLink className="max-w-40 truncate" render={ancestor.render}>
      {ancestor.label}
    </BreadcrumbLink>
  </BreadcrumbItem>
);

const MINIMUM_COUNT_TO_COLLAPSE = 2;
const END_INDEX_BEFORE_LAST_ITEM = -1;

const BreadcrumbsOfResource = ({ ancestors, current }: PropsOfBreadcrumbsOfResource) => {
  if (ancestors.length === EMPTY) {
    return null;
  }

  const parent = ancestors[ancestors.length - OFFSET_FOR_PREVIOUS_INDEX];
  const hasCollapsedAncestors = ancestors.length > MINIMUM_COUNT_TO_COLLAPSE;
  const collapsedAncestors = hasCollapsedAncestors
    ? ancestors.slice(INDEX_OF_SECOND, END_INDEX_BEFORE_LAST_ITEM)
    : [];

  return (
    <>
      <div className="min-w-0 @md/page:hidden">
        <Button
          className="max-w-full justify-start px-0 text-muted-foreground"
          nativeButton={false}
          render={parent.render}
          size="sm"
          variant="ghost"
        >
          <IconChevronLeft aria-hidden="true" />
          <span className="max-w-64 truncate">{parent.label}</span>
        </Button>
      </div>

      <Breadcrumb className="hidden min-w-0 @md/page:block">
        <BreadcrumbList className="h-6 flex-nowrap">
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
                {index > INDEX_OF_FIRST ? <BreadcrumbSeparator /> : null}
                {renderAncestor(ancestor, ancestor.id)}
              </Fragment>
            ))
          )}
          <BreadcrumbSeparator />
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="max-w-md truncate">{current}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
    </>
  );
};

export { BreadcrumbsOfResource };
export type { PropsOfBreadcrumbsOfResource, AncestorOfResource };
