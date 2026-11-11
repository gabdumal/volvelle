import type { PropsWithChildren } from "react";

import { Header, type PropsOfHeader } from "./header";

interface PropsOfPage extends PropsWithChildren {
  propsOfHeader: PropsOfHeader;
}

const Page = ({ children, propsOfHeader }: PropsOfPage) => (
  <section className="flex w-full flex-1 flex-col gap-3 px-4 pt-2 pb-4">
    <Header {...propsOfHeader} />
    <div className="flex flex-col">{children}</div>
  </section>
);

export type { PropsOfPage };
export { Page };
