import { IconArrowLeft } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import { DEFINITION_OF_PROJECT } from "@/features/projects/project.definition";
import { PageForEntityIsNotFound } from "@/shared/components/feedback/page-for-entity-is-not-found";
import { Button } from "@/shared/components/ui/button";

const PageForProjectIsNotFound = () => (
  <PageForEntityIsNotFound
    action={
      <Button nativeButton={false} render={<Link to="/projects" />} size="sm">
        <IconArrowLeft />
        Return to projects
      </Button>
    }
    description={`The requested ${DEFINITION_OF_PROJECT.names.singular} does not exist or may have been deleted.`}
    namesOfEntity={DEFINITION_OF_PROJECT.names}
  />
);

export { PageForProjectIsNotFound };
