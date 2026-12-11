import { Progress, ProgressLabel, ProgressValue } from "@/shared/components/ui/progress";
import { formatPercentage, percentageOfTotal } from "@/shared/lib/numbers";

interface PropsOfStatusOfProgress {
  concludedTerm: string;
  countOfAll: number;
  countOfConcluded: number;
  nameOfResource: string;
}

const StatusOfProgress = ({
  concludedTerm,
  countOfAll,
  countOfConcluded,
  nameOfResource,
}: PropsOfStatusOfProgress) => {
  const percentageOfConcluded = percentageOfTotal(countOfConcluded, countOfAll);

  return (
    <Progress
      aria-label={`${formatPercentage(percentageOfConcluded)}% of ${nameOfResource} ${concludedTerm}`}
      className="w-full gap-1"
      value={percentageOfConcluded}
    >
      <ProgressLabel>
        {countOfConcluded.toLocaleString()} / {countOfAll.toLocaleString()} {concludedTerm}
      </ProgressLabel>
      <ProgressValue />
    </Progress>
  );
};

export { StatusOfProgress };
export type { PropsOfStatusOfProgress };
