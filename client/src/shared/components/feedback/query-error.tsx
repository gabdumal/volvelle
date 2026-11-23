interface PropsOfStateOfBoundaryOfQueryError {
  error: unknown;
}

const StateOfBoundaryOfQueryError = ({ error }: PropsOfStateOfBoundaryOfQueryError) => {
  let message = "An unexpected error occurred while loading this view.";

  if (error instanceof Error) {
    const { message: errorMessage } = error;
    message = errorMessage;
  }

  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="heading-2">Unable to load this view</h1>
      <p className="mt-2 text-sm text-muted-foreground">{message}</p>
    </main>
  );
};

export { StateOfBoundaryOfQueryError };
