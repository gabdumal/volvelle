import type {
  ProjectInListOfProjects,
  ResponseOfProjectDetails,
} from "@/shared/api/generated/projects/commands";

import { IDS_OF_DEVELOPMENT_FIXTURES } from "@/shared/development/ids-of-development-fixtures";

const PROJECT = {
  id: IDS_OF_DEVELOPMENT_FIXTURES.project,
  name: "Adugo research",
  notes: "Development fixture for project pages and project selectors.",
} satisfies ResponseOfProjectDetails;

const SECONDARY_PROJECT = {
  id: IDS_OF_DEVELOPMENT_FIXTURES.projectSecondary,
  name: "Abstract strategy games",
  notes: "A second project used to exercise populated collection states.",
} satisfies ResponseOfProjectDetails;

const PROJECTS = [PROJECT, SECONDARY_PROJECT] satisfies ProjectInListOfProjects[];
const EMPTY_PROJECTS: ProjectInListOfProjects[] = [];

export { EMPTY_PROJECTS, PROJECT, PROJECTS, SECONDARY_PROJECT };
