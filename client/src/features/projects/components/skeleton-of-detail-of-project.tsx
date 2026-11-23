import { Page } from "@/shared/components/layout/page";
import { Skeleton } from "@/shared/components/ui/skeleton";

const SkeletonOfDetailOfProject = () => (
  <Page>
    <div className="flex flex-col gap-2">
      <Skeleton className="h-9 w-64 max-w-full" />
      <Skeleton className="h-4 w-80 max-w-full" />
      <div className="flex gap-2 pt-1">
        <Skeleton className="h-9 w-24 grow" />
        <Skeleton className="h-9 w-24 grow" />
      </div>
    </div>
    <div className="flex flex-col gap-5 pt-3">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <Skeleton className="h-9 w-36" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  </Page>
);

export { SkeletonOfDetailOfProject };
