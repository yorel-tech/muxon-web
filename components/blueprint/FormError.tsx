export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-sm text-error-800 dark:border-error-800 dark:bg-error-900/20 dark:text-error-400"
    >
      {message}
    </div>
  );
}
