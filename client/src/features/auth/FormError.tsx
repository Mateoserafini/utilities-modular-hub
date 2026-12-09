export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-stock bg-danger-soft px-3 py-2 text-sm text-danger">
      {message}
    </p>
  );
}
