export function SandboxBanner() {
  return (
    <div role="status" className="flex items-center justify-center gap-2 border-b border-sandbox/20 bg-[#1a1405] px-4 py-1.5 text-center text-xs text-sandbox">
      <span className="size-1.5 rounded-full bg-sandbox" aria-hidden />
      <span><span className="max-sm:hidden">Sandbox mode. </span>Demo funds only, no real value.<span className="max-sm:hidden"> Real-money play is disabled.</span></span>
    </div>
  );
}
