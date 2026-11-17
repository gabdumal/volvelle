import { Link, Outlet, useOutletContext, useParams } from "react-router";

import type { DtoOfProject } from "@/shared/api/tauri";

import { EntityQueryBoundary } from "@/components/entity/entity-query-boundary";
import { NotFoundEntity } from "@/components/entity/not-found-entity";

import { isNotFoundErrorOfProject } from "./api/api-of-project";
import { useGetQueryOfProject } from "./api/queries-of-project";
import {
  pathsOfProject,
  presentationOfProject,
} from "./presentation/presentation-of-project";

const ProjectRouteBoundary = () => {
  const { idOfProject } = useParams<{ idOfProject: string }>();
  const projectQuery = useGetQueryOfProject(idOfProject);

  return (
    <EntityQueryBoundary
      domainQuery={projectQuery}
      entityNameInSingular={presentationOfProject.entity.name.singular}
      idOfRecord={idOfProject}
      isNotFoundError={isNotFoundErrorOfProject}
      notFoundFallback={
        <NotFoundEntity
          entityNameInPlural={presentationOfProject.entity.name.plural}
          entityNameInSingular={presentationOfProject.entity.name.singular}
          propsOfButton={{
            render: <Link to={pathsOfProject.collection} />,
          }}
        />
      }
    >
      {(project) => <Outlet context={project} />}
    </EntityQueryBoundary>
  );
};

const useProjectRouteContext = () => useOutletContext<DtoOfProject>();

export { ProjectRouteBoundary, useProjectRouteContext };
