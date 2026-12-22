'use client';

import { RaikaMark, cn } from '@nocta/ui';
import { useEffect } from 'react';

const COOKIE = 'raika_vault';

/** Vault doors that part over the home page, once per browser session. Plain CSS, so they always get out of the way. */
export function VaultDoors() {
  useEffect(() => { document.cookie = `${COOKIE}=open; path=/; samesite=lax`; }, []);
  return (
    <div className="pointer-events-none fixed inset-0 z-[70] flex animate-doors-gone overflow-hidden motion-reduce:hidden" aria-hidden>
      {(['left', 'right'] as const).map((side) => (
        <div key={side} className={cn('relative h-full w-1/2 overflow-hidden', side === 'left' ? 'animate-door-left' : 'animate-door-right')}
          style={{ background: `repeating-linear-gradient(${side === 'left' ? 90 : 270}deg, #1b1050 0 3px, #2a1a78 3px 74px, #120a3a 74px 78px)` }}>
          <span className={cn('absolute inset-y-0 w-3 bg-gradient-to-b from-[#ffe9a8] via-[#e08a12] to-[#ffe08a]', side === 'left' ? 'right-0' : 'left-0')} />
          <span className={cn('absolute top-1/2 size-[min(74vmin,620px)] -translate-y-1/2', side === 'left' ? 'right-0 translate-x-1/2' : 'left-0 -translate-x-1/2')}>
            <span className="block size-full animate-dial rounded-full p-[4.5%] shadow-[0_0_90px_rgb(0_0_0/0.8)] [background:conic-gradient(#fff0b8,#d9820e,#ffe39a,#a85406,#ffd978,#e8960f,#fff0b8)]">
              <span className="grid size-full place-items-center rounded-full bg-[radial-gradient(circle,#4a26c4,#160b45_72%)] shadow-[inset_0_0_60px_rgb(0_0_0/0.7)]">
                <svg viewBox="0 0 200 200" className="col-start-1 row-start-1 size-full">{Array.from({ length: 12 }, (_, i) => <circle key={i} cx="100" cy="13" r="5.5" fill="#ffc94a" transform={`rotate(${i * 30} 100 100)`} />)}{[0, 60, 120].map((a) => <rect key={a} x="26" y="95" width="148" height="10" rx="5" fill="#f0a21c" transform={`rotate(${a} 100 100)`} />)}</svg>
                <span className="col-start-1 row-start-1 grid size-[46%] place-items-center rounded-full bg-[#1a0f50] shadow-[0_0_0_10px_#ffc94a]"><RaikaMark size={200} className="size-[78%]" /></span>
              </span>
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}
