import type { ReactElement } from "react";

import { IconPencil } from "@tabler/icons-react";

import {
  DialogForResourceDeletion,
  type PropsOfDialogForResourceDeletion,
} from "@/shared/components/resources/dialog-for-resource-deletion";
import { Button } from "@/shared/components/ui/button";

interface PropsOfActionsOfDetailsOfResource extends PropsOfDialogForResourceDeletion {
  canDelete?: boolean;
  editLink: ReactElement;
}

const ActionsOfDetailsOfResource = ({
  canDelete = true,
  editLink,
  ...deleteProps
}: PropsOfActionsOfDetailsOfResource) => (
  <>
    <Button nativeButton={false} render={editLink} size="sm" variant="secondary">
      <IconPencil aria-hidden="true" />
      Edit
    </Button>
    {canDelete ? <DialogForResourceDeletion {...deleteProps} /> : null}
  </>
);

export { ActionsOfDetailsOfResource };
export type { PropsOfActionsOfDetailsOfResource };
