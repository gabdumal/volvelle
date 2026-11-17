import type { PropsWithChildren } from "react";

import { NewEntityButton } from "@/components/entity/new-entity-button";
import { Page } from "@/components/page/page";
import { capitalizeFirst } from "@/lib/capitalize";

interface PropsOfListPage extends PropsWithChildren {
  entityNameInPlural: string;
  entityNameInSingular: string;
  subtitle?: string;
  toCreate: string;
}

const ListPage = ({
  children,
  entityNameInPlural,
  entityNameInSingular,
  subtitle,
  toCreate,
}: PropsOfListPage) => (
  <Page
    propsOfHeader={{
      buttons: [
        <NewEntityButton
          entityNameInSingular={entityNameInSingular}
          key={`new-${toCreate}-button`}
          to={toCreate}
        />,
      ],
      propsOfHeadingSection: {
        subtitle,
        title: capitalizeFirst(entityNameInPlural),
      },
    }}
  >
    <div className="flex flex-col gap-3">{children}</div>
  </Page>
);

export type { PropsOfListPage };
export { ListPage };
