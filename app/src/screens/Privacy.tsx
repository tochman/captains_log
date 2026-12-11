import { useEffect, useState } from 'react';
import type { PrivacyInfo } from '@captains-log/shared';
import type { ApiClient } from '../api/client';
import { Panel } from '../ui/Panel';

/** Who receives what, and why (FR-045). Text comes from the server so there is one source. */
export function Privacy({ api }: { api: Pick<ApiClient, 'privacy'> }) {
  const [info, setInfo] = useState<PrivacyInfo | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api.privacy().then(setInfo, () => setError(true));
  }, [api]);

  return (
    <Panel title="Privacy">
      {error && (
        <p role="alert" className="cl-error">
          Couldn’t load the privacy information. Please try again.
        </p>
      )}
      {info && (
        <div className="cl-privacy">
          {info.providers.map((p) => (
            <details key={p.role}>
              <summary>{p.provider}</summary>
              <p>
                <strong>Receives:</strong> <span>{p.receives}</span>
              </p>
              <p>
                <strong>Why:</strong> <span>{p.purpose}</span>
              </p>
              <p>
                <strong>Retention:</strong> <span>{p.retention}</span>
              </p>
            </details>
          ))}
        </div>
      )}
    </Panel>
  );
}
