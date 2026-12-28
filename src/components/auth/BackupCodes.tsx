import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Printer } from 'lucide-react';
import { DataError } from '@/components/common/DataStatus';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { createBackupCodes } from './backupCodes';

/** Only the codes go on paper: no page around them, and no name of the person or the hospital. */
const PRINT_ONLY_CODES = `@media print {
  body > :not([data-print-sheet]) { display: none !important; }
  body[data-scroll-locked] { overflow: visible !important; }
}`;

/** Makes a new set of backup codes and shows it once. */
export function BackupCodes({ onDone }: { onDone: () => void }) {
  const [codes, setCodes] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const asked = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const make = useCallback(async () => {
    setFailed(false);
    try {
      setCodes(await createBackupCodes());
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    heading.current?.focus();
    // Each request replaces the codes of the one before, so it must happen once.
    if (asked.current) return;
    asked.current = true;
    void make();
  }, [make]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText((codes ?? []).join('\n'));
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };

  const list = (label?: string) => (
    <ul className="grid grid-cols-2 gap-x-6 gap-y-2 font-mono text-sm" aria-label={label}>
      {codes?.map((code) => (
        <li key={code}>{code}</li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 ref={heading} tabIndex={-1} className="text-base font-semibold outline-none">
          Save your backup codes
        </h2>
        <p className="text-sm text-muted-foreground">
          If you lose your phone, one of these codes lets you sign in. Each works once. We cannot
          show them again.
        </p>
      </div>

      {failed ? (
        <>
          <DataError resource="your backup codes" onRetry={() => void make()} />
          <p className="text-sm">
            Two-factor authentication is on. You can make the codes later on My profile. Without
            them, a lost phone locks you out.
          </p>
        </>
      ) : codes ? (
        <>
          <div className="rounded-lg border p-4">{list('Backup codes')}</div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={copy}>
              {copied === 'yes' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              {copied === 'yes' ? 'Copied' : 'Copy codes'}
            </Button>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer aria-hidden="true" />
              Print codes
            </Button>
          </div>
          <p role="status" className="text-sm text-muted-foreground empty:hidden">
            {copied === 'failed' && 'Could not copy. Print the codes or write them down.'}
          </p>
          {createPortal(
            <div data-print-sheet className="hidden space-y-3 p-6 print:block">
              <style>{PRINT_ONLY_CODES}</style>
              <p className="font-semibold">Backup codes. Each works once. Keep them private.</p>
              {list()}
            </div>,
            document.body
          )}
        </>
      ) : (
        <div role="status" aria-label="Making your backup codes">
          <Skeleton className="h-44 w-full" />
        </div>
      )}

      {(codes || failed) && (
        <Button variant={failed ? 'outline' : 'default'} onClick={onDone}>
          {failed ? 'Continue without codes' : 'I have saved them'}
        </Button>
      )}
    </div>
  );
}
