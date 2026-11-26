// oxlint-disable typescript/strict-boolean-expressions no-undefined

import type { ComponentProps } from "react";

import { IconChevronLeft, IconChevronRight, IconDots } from "@tabler/icons-react";
import { cn } from "cn";

import { Button } from "@/shared/components/ui/button";

const Pagination = ({ className, ...props }: ComponentProps<"nav">) => (
  <nav
    aria-label="pagination"
    className={cn("mx-auto flex w-full justify-center", className)}
    data-slot="pagination"
    role="navigation"
    {...props}
  />
);

const PaginationContent = ({ className, ...props }: ComponentProps<"ul">) => (
  <ul
    className={cn("flex items-center gap-1", className)}
    data-slot="pagination-content"
    {...props}
  />
);

const PaginationItem = ({ ...props }: ComponentProps<"li">) => (
  <li data-slot="pagination-item" {...props} />
);

type PaginationLinkProps = {
  isActive?: boolean;
} & Pick<ComponentProps<typeof Button>, "size"> &
  ComponentProps<"a">;

const PaginationLink = ({ className, isActive, size = "icon", ...props }: PaginationLinkProps) => (
  <Button
    className={cn(className)}
    nativeButton={false}
    render={
      <a
        aria-current={isActive ? "page" : undefined}
        data-active={isActive}
        data-slot="pagination-link"
        {...props}
      />
    }
    size={size}
    variant={isActive ? "outline" : "ghost"}
  />
);

const PaginationPrevious = ({
  className,
  text = "Previous",
  ...props
}: ComponentProps<typeof PaginationLink> & { text?: string }) => (
  <PaginationLink
    aria-label="Go to previous page"
    className={cn("pl-2!", className)}
    size="default"
    {...props}
  >
    <IconChevronLeft data-icon="inline-start" />
    <span className="hidden sm:block">{text}</span>
  </PaginationLink>
);

const PaginationNext = ({
  className,
  text = "Next",
  ...props
}: ComponentProps<typeof PaginationLink> & { text?: string }) => (
  <PaginationLink
    aria-label="Go to next page"
    className={cn("pr-2!", className)}
    size="default"
    {...props}
  >
    <span className="hidden sm:block">{text}</span>
    <IconChevronRight data-icon="inline-end" />
  </PaginationLink>
);

const PaginationEllipsis = ({ className, ...props }: ComponentProps<"span">) => (
  <span
    aria-hidden
    className={cn(
      "flex size-9 items-center justify-center [&_svg:not([class*='size-'])]:size-4",
      className,
    )}
    data-slot="pagination-ellipsis"
    {...props}
  >
    <IconDots />
    <span className="sr-only">More pages</span>
  </span>
);

export {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
};
