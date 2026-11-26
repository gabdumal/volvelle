import { DataTableFrame } from "@/shared/components/collections/data-table/data-table-frame";
import { ResourceMobileRowSkeleton } from "@/shared/components/collections/data-table/resource-mobile-row-skeleton";
import { SearchInputSkeleton } from "@/shared/components/collections/search-input";
import { Skeleton } from "@/shared/components/ui/skeleton";

const ROW_KEYS = ["one", "two", "three", "four", "five"] as const;

const DataTableToolbarSkeleton = () => (
  <div className="flex min-w-0 flex-col gap-2 @sm/page:flex-row @sm/page:items-center">
    <div className="min-w-0 flex-1">
      <SearchInputSkeleton />
    </div>
    <Skeleton className="h-8 w-full rounded-3xl @sm/page:w-40 @md/page:hidden" />
  </div>
);

const DataTablePaginationSkeleton = () => (
  <div className="flex items-center justify-between gap-3">
    <Skeleton className="h-3 w-24" />
    <div className="flex items-center gap-1">
      <Skeleton className="size-8 rounded-full" />
      <Skeleton className="size-8 rounded-full" />
    </div>
  </div>
);

const DataTableSkeleton = () => (
  <div aria-label="Loading collection" className="flex w-full min-w-0 flex-col gap-3">
    <DataTableToolbarSkeleton />

    <DataTableFrame className="hidden @md/page:block">
      <div className="grid grid-cols-[minmax(12rem,1fr)_minmax(12rem,2fr)] gap-4 border-b bg-muted/30 px-4 py-3">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-3 w-32" />
      </div>
      {ROW_KEYS.map((key) => (
        <div
          className="grid grid-cols-[minmax(12rem,1fr)_minmax(12rem,2fr)] items-center gap-4 border-b px-4 py-4 last:border-b-0"
          key={key}
        >
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      ))}
    </DataTableFrame>

    <div className="grid gap-2 @md/page:hidden">
      {ROW_KEYS.map((key) => (
        <ResourceMobileRowSkeleton key={key} />
      ))}
    </div>

    <DataTablePaginationSkeleton />
  </div>
);

export { DataTableSkeleton };
