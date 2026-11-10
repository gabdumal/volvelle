const projectRoot = ["projects"] as const;

const projectKeys = {
  all: projectRoot,
  detail: (id: string) => [...projectRoot, "detail", id] as const,
  details: () => [...projectRoot, "detail"] as const,
  list: () => [...projectRoot, "list"] as const,
};

export { projectKeys };
