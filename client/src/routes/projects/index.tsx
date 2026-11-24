import { createFileRoute, stripSearchParams, useNavigate, useSearch } from "@tanstack/react-router";
import { z } from "zod";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { ListPageForProject } from "@/features/projects/list-page-for-projects";
import { LIST_PAGE_PREVIEW_STATES } from "@/shared/components/lists/list-page-state";

// Preview a list state without requiring a matching backend response.
// /projects?preview=loading|error|empty|no-results
const DEFAULT_SEARCH_OF_PROJECT_LIST = { searchTerm: "" };

const SCHEMA_OF_SEARCH_OF_PROJECT_LIST = z.object({
  preview: z.enum(LIST_PAGE_PREVIEW_STATES).optional(),
  searchTerm: z.string().default(""),
});

const ProjectListRouteComponent = () => {
  const { preview, searchTerm } = useSearch({ from: "/projects/" });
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

  return (
    <ListPageForProject
      onSearchChange={handleSearchChange}
      previewState={preview}
      searchQuery={searchTerm}
    />
  );
};

/* oxlint-disable sort-keys */
const Route = createFileRoute("/projects/")({
  component: ProjectListRouteComponent,
  errorComponent: () => <div>TODO: Error</div>,
  validateSearch: SCHEMA_OF_SEARCH_OF_PROJECT_LIST,
  search: {
    middlewares: [stripSearchParams(DEFAULT_SEARCH_OF_PROJECT_LIST)],
  },
  loaderDeps: ({ search }) => ({ preview: search.preview }),
  loader: async ({ context, deps }) => {
    if (deps.preview) {
      return null;
    }

    await context.queryClient.query({
      ...queriesOfProject.list(),
      staleTime: "static",
    });

    return null;
  },
  pendingComponent: () => <div>TODO: Pending</div>,
});
/* oxlint-enable sort-keys */

export { Route };
