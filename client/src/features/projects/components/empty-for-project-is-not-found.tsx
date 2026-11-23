import { Link } from "react-router";

import { EmptyForEntityIsNotFound } from "@/components/empty/empty-for-entity-is-not-found";

import { pathsOfProject, presentationOfProject } from "../presentation/presentation-of-project";

const EmptyForProjectIsNotFound = () => (
  <div>
    <EmptyForEntityIsNotFound
      nameOfEntityInPlural={presentationOfProject.entity.name.plural}
      nameOfEntityInSingular={presentationOfProject.entity.name.singular}
      propsOfButton={{
        render: <Link to={pathsOfProject.list} />,
      }}
    />
  </div>
);

export { EmptyForProjectIsNotFound };
