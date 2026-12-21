import { Card } from '@nocta/ui';
import type { ReactNode } from 'react';
import { Art } from './game-art';

export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col pb-6 md:pb-12">
      {/* The cat rests its paws on the top edge of the card. */}
      <Art name="cat" eager className="relative z-10 mx-auto -mb-5 size-44" />
      <Card className="p-6 pt-9 md:p-8 md:pt-10">
        <h1 className="font-display text-2xl font-black tracking-[-0.04em]">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-ink-2">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </Card>
      {footer && <div className="mt-4 text-center text-sm text-ink-2">{footer}</div>}
    </div>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return <div role="alert" className="rounded-input border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative">{message}</div>;
}

export function FormNotice({ children }: { children: ReactNode }) {
  return <div role="status" className="rounded-input border border-positive/30 bg-positive/10 px-3 py-2 text-sm text-positive">{children}</div>;
}
