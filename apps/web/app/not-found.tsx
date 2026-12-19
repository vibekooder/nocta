import { Button } from '@nocta/ui';
import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-24 text-center">
      <div className="font-mono text-sm text-accent">404</div>
      <h1 className="mt-2 font-display text-2xl font-semibold">This page does not exist</h1>
      <Link href="/" className="mt-6"><Button variant="secondary">Back to home</Button></Link>
    </div>
  );
}
