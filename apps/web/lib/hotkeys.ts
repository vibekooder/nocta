'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';

const KEY = 'raika:hotkeys';
const EVENT = 'raika:hotkeys';

const subscribe = (fn: () => void) => { window.addEventListener(EVENT, fn); return () => window.removeEventListener(EVENT, fn); };
const read = () => localStorage.getItem(KEY) === 'on';

/** Hotkeys are off until the player turns them on, because the space bar then places a bet. */
export function useHotkeysOn(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, read, () => false);
  return [on, (next) => { localStorage.setItem(KEY, next ? 'on' : 'off'); window.dispatchEvent(new Event(EVENT)); }];
}

/** Runs an action for a key (`event.code`, such as Space or KeyQ) unless the player is typing or a dialog is open. */
export function useHotkeys(map: Record<string, (() => void) | undefined>) {
  const [on] = useHotkeysOn();
  const latest = useRef(map);
  useEffect(() => { latest.current = map; });
  useEffect(() => {
    if (!on) return;
    const down = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement;
      const action = latest.current[e.code];
      if (!action || e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role="dialog"]')) return;
      if (at.isContentEditable || at.matches('textarea, select, input:not([type="range"], [type="checkbox"])')) return;
      e.preventDefault();
      at.blur(); // otherwise the space bar also presses the button that has focus
      action();
    };
    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, [on]);
}
