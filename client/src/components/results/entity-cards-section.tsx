import type { PropsWithChildren } from "react";

const EntityCardsSection = ({ children }: PropsWithChildren) => (
  <div className="grid gap-4 lg:grid-cols-2">{children}</div>
);

export { EntityCardsSection };
