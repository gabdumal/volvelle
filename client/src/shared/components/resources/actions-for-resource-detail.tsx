import type { ReactElement } from "react";

import { IconPencil } from "@tabler/icons-react";

import {
  DialogForEntityDeletion,
  type PropsOfDialogForEntityDeletion,
} from "@/shared/components/details/dialog-for-entity-deletion";
import { Button } from "@/shared/components/ui/button";

interface PropsOfActionsForResourceDetail extends PropsOfDialogForEntityDeletion {
  editLink: ReactElement;
}

const ActionsForResourceDetail = ({
  editLink,
  ...deleteProps
}: PropsOfActionsForResourceDetail) => (
  <>
    <Button nativeButton={false} render={editLink} size="sm" variant="outline">
      <IconPencil aria-hidden="true" />
      Edit
    </Button>
    <DialogForEntityDeletion {...deleteProps} />
  </>
);

export { ActionsForResourceDetail };
export type { PropsOfActionsForResourceDetail };
