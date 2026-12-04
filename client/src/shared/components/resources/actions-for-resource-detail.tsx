import type { ReactElement } from "react";

import { IconPencil } from "@tabler/icons-react";

import {
  DialogForResourceDeletion,
  type PropsOfDialogForResourceDeletion,
} from "@/shared/components/resources/dialog-for-resource-deletion";
import { Button } from "@/shared/components/ui/button";

interface PropsOfActionsForResourceDetail extends PropsOfDialogForResourceDeletion {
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
    <DialogForResourceDeletion {...deleteProps} />
  </>
);

export { ActionsForResourceDetail };
export type { PropsOfActionsForResourceDetail };
