import { QueryErrorResetBoundary } from "@tanstack/react-query";
import { Component, type ReactNode, Suspense } from "react";

interface PropsOfBoundaryOfQueryError {
  children: ReactNode;
  onReset: () => void;
  renderError: (error: Error, retry: () => void) => ReactNode;
}

interface StateOfBoundaryOfQueryError {
  error: Error | null;
}

class BoundaryOfQueryError extends Component<
  PropsOfBoundaryOfQueryError,
  StateOfBoundaryOfQueryError
> {
  public constructor(props: PropsOfBoundaryOfQueryError) {
    super(props);
    this.state = { error: null };
  }

  public static getDerivedStateFromError(error: unknown): StateOfBoundaryOfQueryError {
    const normalizedError =
      error instanceof Error
        ? error
        : new Error("An unexpected error occurred while loading this data.");

    return { error: normalizedError };
  }

  private readonly retry = (): void => {
    this.props.onReset();
    this.setState({ error: null });
  };

  public render(): ReactNode {
    const { error } = this.state;
    if (error) {
      return this.props.renderError(error, this.retry);
    }
    return this.props.children;
  }
}

interface PropsOfBoundaryOfQuerySuspense {
  children: ReactNode;
  fallback: ReactNode;
  renderError: (error: Error, retry: () => void) => ReactNode;
}

const BoundaryOfQuerySuspense = ({
  children,
  fallback,
  renderError,
}: PropsOfBoundaryOfQuerySuspense) => (
  <QueryErrorResetBoundary>
    {({ reset }) => (
      <BoundaryOfQueryError onReset={reset} renderError={renderError}>
        <Suspense fallback={fallback}>{children}</Suspense>
      </BoundaryOfQueryError>
    )}
  </QueryErrorResetBoundary>
);

export { BoundaryOfQueryError, BoundaryOfQuerySuspense };
export type {
  PropsOfBoundaryOfQueryError,
  PropsOfBoundaryOfQuerySuspense,
  StateOfBoundaryOfQueryError,
};
