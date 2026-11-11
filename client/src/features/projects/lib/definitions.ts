const routeName = "projects";
const entityNameInSingular = "project";
const entityNameInPlural = "projects";
const entityDescription =
  "Projects keep your game ideas, prototypes, and experiments organized in one place.";

const definitionsOfProject = {
  entityDescription,
  entityNameInPlural,
  entityNameInSingular,
  routeName,
} as const;

export { definitionsOfProject };
