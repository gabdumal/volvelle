import { EditFormOfPrototype } from "@/features/prototypes/forms/edit-form-of-prototype";
import { Route as routeOfPrototype } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";

const EditPageOfPrototype = () => {
  const { prototype } = routeOfPrototype.useRouteContext();

  return <EditFormOfPrototype key={prototype.id} prototype={prototype} />;
};

export { EditPageOfPrototype };
