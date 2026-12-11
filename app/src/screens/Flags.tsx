import { useCallback, useEffect, useState } from 'react';
import type { Flag } from '@captains-log/shared';
import type { ApiClient } from '../api/client';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';

type Api = Pick<ApiClient, 'flags' | 'acknowledgeFlag'>;

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Unexpected changes to a journal document (US5, FR-041). Neutral wording; metadata only. */
export function Flags({ api, onChange }: { api: Api; onChange: () => void }) {
  const [flags, setFlags] = useState<Flag[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setFlags(await api.flags());
      setError(null);
    } catch {
      setError('Couldn’t check for unexpected changes. Please try again.');
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <p role="alert" className="cl-error">{error}</p>;
  if (!flags.length) return null;
  return (
    <>
      {flags.map((f) => (
        <Panel key={f.documentId} title="Unexpected change requiring review">
          <p>
            {f.modifiedByOwner === false ? 'Another account changed a journal document' : 'Google did not say who made the change to a journal document'}
            {f.modifiedTime ? ` (last changed ${when(f.modifiedTime)}).` : '.'}
          </p>
          <p>Saves to this document are paused until you have looked at it in Google Docs. The document’s history may be incomplete.</p>
          <Button
            variant="primary"
            onClick={() =>
              void api.acknowledgeFlag(f.documentId).then(
                () => (onChange(), load()),
                () => setError('Couldn’t record your review. Please try again.'),
              )
            }
          >
            I’ve reviewed this
          </Button>
        </Panel>
      ))}
    </>
  );
}
