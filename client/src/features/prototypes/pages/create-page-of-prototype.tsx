import { CreateFormOfPrototype } from "@/features/prototypes/forms/create-form-of-prototype";
import { Route as routeOfProject } from "@/routes/projects/$idOfProject/route";

const CreatePageOfPrototype = () => {
  const project = routeOfProject.useLoaderData();

  return <CreateFormOfPrototype project={project} />;
};

export { CreatePageOfPrototype };
