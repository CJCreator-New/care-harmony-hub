import { useState } from 'react';
import { format } from 'date-fns';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const joinLink = (token: string) => `${window.location.origin}/hospital/join/${token}`;

/** The link that lets one invited person make their account, ready to copy. */
export function JoinLink({ token, expiresAt }: { token: string; expiresAt: string }) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(joinLink(token));
      setResult('copied');
    } catch {
      setResult('failed');
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          readOnly
          aria-label="Join link"
          value={joinLink(token)}
          onFocus={(event) => event.target.select()}
          className="identifier min-w-0 flex-1 basis-48"
        />
        <Button onClick={copy}>
          {result === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {result === 'copied' ? 'Copied' : 'Copy link'}
        </Button>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {result === 'failed'
          ? 'Could not copy. Select the link and copy it.'
          : `It works once, until ${format(new Date(expiresAt), 'd MMM yyyy, HH:mm')}.`}
      </p>
    </div>
  );
}
