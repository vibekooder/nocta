export function SandboxBanner() {
  return (
    <div role="status" className="flex items-center justify-center gap-2 border-b border-sandbox/20 bg-sandbox/10 px-4 py-1.5 text-center text-xs text-sandbox">
      <span className="size-1.5 rounded-full bg-sandbox" aria-hidden />
      Sandbox mode. Demo funds only, no real value. Real-money play is disabled.
    </div>
  );
}
