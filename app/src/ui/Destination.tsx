import type { Me } from '@captains-log/shared';
import { Icon } from './Icon';

/** The Google Docs destination card from the drafts. The state is in words, not only a tick. */
export function Destination({ title, detail, status }: { title: string; detail: string; status?: Me['google']['status'] }) {
  const connected = status === 'CONNECTED';
  return (
    <div className="cl-destination">
      <Icon name="doc" size={28} />
      <div>
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
      {status && (
        <span className="cl-destination__state" data-ok={connected}>
          {connected && <Icon name="check" size={18} />}
          {connected ? 'Connected' : 'Not connected'}
        </span>
      )}
    </div>
  );
}
