import type { ReactNode } from "react";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { BadgeForSimulationStatus } from "@/features/simulations/components/badge-for-simulation-status";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";

interface PropsOfCardForSimulation {
  actions?: ReactNode;
  children?: ReactNode;
  description?: string;
  heading?: string;
  leading?: ReactNode;
  simulation: DtoOfSimulation;
}

const CardForSimulation = ({
  actions,
  children,
  description,
  heading,
  leading,
  simulation,
}: PropsOfCardForSimulation) => (
  <Card size="sm">
    {typeof heading === "string" ? (
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle>{heading}</CardTitle>
        <BadgeForSimulationStatus status={simulation.status} />
      </CardHeader>
    ) : null}
    <CardContent className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {leading}
          <div className="min-w-0">
            <p className="truncate font-medium">{simulation.name}</p>
            <p className="text-xs text-muted-foreground">
              {simulation.countOfTrialsRequested.toLocaleString()} trials
              {typeof description === "string" ? ` · ${description}` : ""}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {typeof heading === "undefined" ? (
            <BadgeForSimulationStatus status={simulation.status} />
          ) : null}
          {actions}
        </div>
      </div>
      {children}
    </CardContent>
  </Card>
);

export { CardForSimulation };
