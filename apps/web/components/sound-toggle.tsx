'use client';

import { cn } from '@nocta/ui';
import { Volume2, VolumeX } from 'lucide-react';
import { setSound, sound, useSoundOn } from '@/lib/sound';

export function SoundToggle({ className }: { className?: string }) {
  const on = useSoundOn();
  return (
    <button type="button" aria-pressed={on} aria-label="Sound" title={on ? 'Sound on' : 'Sound off'} onClick={() => { setSound(!on); if (!on) sound.coin(2); }}
      className={cn('grid shrink-0 place-items-center text-ink-2 hover:text-ink', className)}>
      {on ? <Volume2 size={19} /> : <VolumeX size={19} />}
    </button>
  );
}
