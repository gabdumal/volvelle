import type { PropsWithChildren } from "react";

const EntityCardsSection = ({ children }: PropsWithChildren) => (
  <div className="grid gap-4 @2xl/page:grid-cols-2">{children}</div>
);

export { EntityCardsSection };
