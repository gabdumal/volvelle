import type { PropsWithChildren } from "react";

import { NewEntityButton } from "@/components/entity/new-entity-button";
import { Page } from "@/components/page/page";
import { capitalizeFirst } from "@/lib/capitalize";

interface PropsOfListPage extends PropsWithChildren {
  entityNameInPlural: string;
  entityNameInSingular: string;
  routeName: string;
  subtitle?: string;
}

const ListPage = ({
  children,
  entityNameInPlural,
  entityNameInSingular,
  routeName,
  subtitle,
}: PropsOfListPage) => (
  <Page
    propsOfHeader={{
      buttons: [
        <NewEntityButton
          entityNameInSingular={entityNameInSingular}
          key={`new-${routeName}-button`}
          routeName={routeName}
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
