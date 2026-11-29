import type { CSSProperties } from 'react';
import type { FloatingReaction } from '../types';

interface FloatingReactionsOverlayProps {
  reactions: FloatingReaction[];
}

export function FloatingReactionsOverlay({ reactions }: FloatingReactionsOverlayProps) {
  if (reactions.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      {reactions.map((r) => (
        <div
          key={r.id}
          style={
            {
              left: `${r.x}%`,
              bottom: '84px',
              '--drift-x': `${r.driftX}px`,
            } as CSSProperties
          }
          className="animate-float-reaction absolute flex flex-col items-center gap-0.5 select-none"
        >
          <span className="text-3xl sm:text-4xl drop-shadow-sm">{r.emoji}</span>
          <span className="text-[11px] font-medium text-stone-700 dark:text-stone-200 bg-white/85 dark:bg-slate-900/85 px-1.5 py-0.5 rounded shadow-xs whitespace-nowrap">
            {r.senderName}
          </span>
        </div>
      ))}
    </div>
  );
}
