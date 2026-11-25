import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  createFileRoute,
  stripSearchParams,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { z } from "zod";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { PageForProjectListing } from "@/features/projects/page-for-project-listing";
import { NAMES_OF_PROJECT } from "@/shared/api/generated/projects/names";
import { PageForEntityIsNotLoaded } from "@/shared/components/feedback/page-for-entity-is-not-loaded";

const DEFAULT_SEARCH_OF_PROJECT_LIST = { searchTerm: "" };

const SCHEMA_OF_SEARCH_OF_PROJECT_LIST = z.object({
  searchTerm: z.string().default(""),
});

const ProjectListErrorComponent = ({ reset }: ErrorComponentProps) => {
  const { reset: resetQueryErrorBoundary } = useQueryErrorResetBoundary();

  const handleRetry = (): void => {
    resetQueryErrorBoundary();
    reset();
  };

  return <PageForEntityIsNotLoaded nameOfEntity={NAMES_OF_PROJECT.plural} onRetry={handleRetry} />;
};

const ProjectListRouteComponent = () => {
  const { searchTerm } = useSearch({ from: "/projects/" });
  const navigate = useNavigate({ from: "/projects/" });

  const handleSearchChange = (value: string): void => {
    navigate({
      replace: true,
      search: (previous) => ({ ...previous, searchTerm: value }),
    }).catch(() => {
      // A later keystroke can supersede an earlier search navigation.
      // The latest committed route state remains the source of truth.
    });
  };

  return <PageForProjectListing onSearchChange={handleSearchChange} searchQuery={searchTerm} />;
};

/* oxlint-disable sort-keys */
const Route = createFileRoute("/projects/")({
  component: ProjectListRouteComponent,
  errorComponent: ProjectListErrorComponent,
  validateSearch: SCHEMA_OF_SEARCH_OF_PROJECT_LIST,
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH_OF_PROJECT_LIST)],
  },
  // Search filtering is client-side, so changing searchTerm must not reload the list query.
  loaderDeps: () => ({}),
  loader: ({ context }) => {
    context.queryClient.query(queriesOfProject.list()).catch(() => null);

    return null;
  },
  pendingComponent: () => <div>TODO: Pending</div>,
});
/* oxlint-enable sort-keys */

export { Route };
