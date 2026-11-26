import { Link } from "@tanstack/react-router";

import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import { ResourceMobileRow } from "@/shared/components/collections/resource-mobile-row";

interface PropsOfProjectMobileRow {
  record: DtoOfSummaryOfProject;
}

const ProjectMobileRow = ({ record: project }: PropsOfProjectMobileRow) => (
  <ResourceMobileRow
    name={project.name}
    notes={project.notes}
    render={<Link params={{ idOfProject: project.id }} to="/projects/$idOfProject" />}
  />
);

export { ProjectMobileRow };
