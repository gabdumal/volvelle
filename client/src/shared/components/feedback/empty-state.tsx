import type { ReactElement } from "react";

const EmptyState = ({
  action = null,
  description,
  title,
}: {
  title: string;
  description: string;
  action?: ReactElement | null;
}) => (
  <div className="rounded-2xl border border-dashed p-10 text-center">
    <h2 className="heading-2">{title}</h2>
    <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{description}</p>
    {action === null ? null : <div className="mt-5 flex justify-center">{action}</div>}
  </div>
);

export { EmptyState };
