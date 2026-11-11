import type { PropsWithChildren } from "react";

import { Header, type PropsOfHeader } from "./header";

interface PropsOfSection extends PropsWithChildren {
  propsOfHeader: PropsOfHeader;
}

const Section = ({ children, propsOfHeader }: PropsOfSection) => (
  <section className="flex flex-col gap-2">
    <Header {...propsOfHeader} />
    <div className="flex flex-col">{children}</div>
  </section>
);

export type { PropsOfSection };
export { Section };
