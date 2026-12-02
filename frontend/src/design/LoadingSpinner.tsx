export function LoadingSpinner({
  label = "Loading",
  className = "",
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div role="status" className={`flex min-h-28 items-center justify-center ${className}`}>
      <span
        aria-hidden="true"
        className="size-9 animate-spin rounded-full border-[3px] border-[#DDE5DF] border-t-[#356B45] motion-reduce:animate-none"
      />
      <span className="sr-only">{label}</span>
    </div>
  );
}
