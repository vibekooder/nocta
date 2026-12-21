import { Button, buttonClasses } from '@nocta/ui';
import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-24 text-center">
      <div className="font-mono text-sm text-accent">404</div>
      <h1 className="mt-2 font-display text-2xl font-black tracking-[-0.04em]">This page does not exist</h1>
      <Link href="/" className={buttonClasses({ variant: 'secondary', className: 'mt-6' })}>Back to home</Link>
    </div>
  );
}
