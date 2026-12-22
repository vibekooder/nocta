import { cn } from '@nocta/ui';

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]], 5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

export function Die({ value, className }: { value: number; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={cn('shrink-0 drop-shadow-[0_8px_10px_rgb(0_0_0/0.45)]', className)} role="img" aria-label={`Die showing ${value}`}>
      <rect x="2" y="2" width="96" height="96" rx="22" fill="#dfe2f5" /><rect x="2" y="2" width="96" height="90" rx="22" fill="#fff" />
      {PIPS[value]!.map(([x, y]) => <circle key={`${x}${y}`} cx={24 + x * 26} cy={22 + y * 26} r="9.5" fill={value === 1 ? '#ff5a1f' : '#12153a'} />)}
    </svg>
  );
}
