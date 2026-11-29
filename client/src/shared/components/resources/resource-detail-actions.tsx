import type { ReactElement } from "react";

import { IconPencil } from "@tabler/icons-react";

import {
  DialogToDeleteEntity,
  type PropsOfDialogToDeleteEntity,
} from "@/shared/components/details/dialog-to-delete-entity";
import { Button } from "@/shared/components/ui/button";

interface PropsOfResourceDetailActions extends PropsOfDialogToDeleteEntity {
  editLink: ReactElement;
}

const ResourceDetailActions = ({ editLink, ...deleteProps }: PropsOfResourceDetailActions) => (
  <>
    <Button nativeButton={false} render={editLink} size="sm" variant="outline">
      <IconPencil aria-hidden="true" />
      Edit
    </Button>
    <DialogToDeleteEntity {...deleteProps} />
  </>
);

export { ResourceDetailActions };
export type { PropsOfResourceDetailActions };
