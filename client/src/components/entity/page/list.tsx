import type { PropsWithChildren } from "react";

import { NewEntityButton } from "@/components/entity/new-entity-button";
import { Page } from "@/components/page/page";
import { capitalizeFirst } from "@/lib/capitalize";

interface PropsOfListPage extends PropsWithChildren {
  nameOfEntityInPlural: string;
  nameOfEntityInSingular: string;
  subtitle?: string;
  toCreate: string;
}

const ListPage = ({
  children,
  nameOfEntityInPlural,
  nameOfEntityInSingular,
  subtitle,
  toCreate,
}: PropsOfListPage) => (
  <Page
    propsOfHeader={{
      buttons: [
        <NewEntityButton
          key={`new-${toCreate}-button`}
          nameOfEntityInSingular={nameOfEntityInSingular}
          to={toCreate}
        />,
      ],
      propsOfHeadingSection: {
        subtitle,
        title: capitalizeFirst(nameOfEntityInPlural),
      },
    }}
  >
    <div className="flex flex-col gap-3">{children}</div>
  </Page>
);

export type { PropsOfListPage };
export { ListPage };
