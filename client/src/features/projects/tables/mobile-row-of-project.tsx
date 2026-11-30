import { Link } from "@tanstack/react-router";

import type { DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import { MobileRowOfResource } from "@/shared/components/collections/mobile-row-of-resource";

interface PropsOfMobileRowOfProject {
  record: DtoOfSummaryOfProject;
}

const MobileRowOfProject = ({ record: project }: PropsOfMobileRowOfProject) => (
  <MobileRowOfResource
    name={project.name}
    notes={project.notes}
    render={<Link params={{ idOfProject: project.id }} to="/projects/$idOfProject" />}
  />
);

export { MobileRowOfProject };
