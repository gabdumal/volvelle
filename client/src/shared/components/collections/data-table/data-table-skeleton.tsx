import { SearchInputSkeleton } from "@/shared/components/collections/search-input";
import { Skeleton } from "@/shared/components/ui/skeleton";

const ROW_KEYS = ["one", "two", "three", "four", "five"] as const;

const DataTableSkeleton = () => (
  <div aria-label="Loading collection" className="flex w-full min-w-0 flex-col gap-3">
    <SearchInputSkeleton />

    <div className="hidden overflow-hidden rounded-2xl border md:block">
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
    </div>

    <div className="grid gap-2 md:hidden">
      {ROW_KEYS.map((key) => (
        <div className="flex items-center gap-4 rounded-2xl border p-3" key={key}>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-4/5" />
          </div>
          <Skeleton className="size-8 rounded-full" />
        </div>
      ))}
    </div>
  </div>
);

export { DataTableSkeleton };
