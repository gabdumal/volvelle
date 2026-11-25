import { mutationOptions } from "@tanstack/react-query";

import { apiOfProject } from "@/features/projects/api/project.api";

const mutationsOfProject = {
  create: () =>
    mutationOptions({
      mutationFn: apiOfProject.create,
      mutationKey: ["projects", "create"],
    }),
  update: () =>
    mutationOptions({
      mutationFn: apiOfProject.update,
      mutationKey: ["projects", "update"],
    }),
};

export { mutationsOfProject };
