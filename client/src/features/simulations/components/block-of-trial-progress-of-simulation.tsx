import type { DtoOfSummaryOfSimulation } from "@/shared/api/generated/simulations/commands";

import { ProgressOfSimulation } from "@/features/simulations/components/progress-of-simulation";
import { HeadingBlock } from "@/shared/components/layout/heading-block";

interface PropsOfBlockOfTrialProgressOfSimulation {
  countOfTrialsRequested: number;
  summary: DtoOfSummaryOfSimulation;
}

const BlockOfTrialProgressOfSimulation = ({
  countOfTrialsRequested,
  summary,
}: PropsOfBlockOfTrialProgressOfSimulation) => (
  <div className="flex min-w-0 flex-col gap-2">
    <HeadingBlock level="h4" title="Trial progress" />
    <ProgressOfSimulation countOfTrialsRequested={countOfTrialsRequested} summary={summary} />
  </div>
);

export { BlockOfTrialProgressOfSimulation };
export type { PropsOfBlockOfTrialProgressOfSimulation };
