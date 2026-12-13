import { useState } from 'react';
import type { SoftwareInfo } from '../software/reader';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';

/** reading: asking the built-in copy. done: with the checksum still being worked out, or worked out (null: it could not be). */
type Loaded = { phase: 'reading' } | { phase: 'done'; info: SoftwareInfo | null; checksum: string | null | 'working' };

const when = (iso: string) => iso.replace('T', ' ').replace('Z', ' UTC');
const tree = (clean: boolean | null) => (clean === null ? 'Not known' : clean ? 'Clean' : 'Uncommitted changes when it was built');

/**
 * Settings > Software information (spec 008, US-0606): which build is installed and what is inside it. Quiet and
 * secondary: closed until asked, small text that follows the system text size, values that can be selected or
 * copied. Everything shown comes from the bill of materials built into the app, plus the checksum of the
 * installed package, worked out on the device so it can be compared with the file beside the APK. Nothing is sent.
 */
export function SettingsSoftware({
  read,
  checksum,
  copy,
}: {
  read: () => Promise<SoftwareInfo | null>;
  checksum: () => Promise<string | null>;
  copy: (text: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  async function toggle() {
    setOpen(!open);
    if (open || loaded) return; // read once, however often it is opened
    setLoaded({ phase: 'reading' });
    const info = await read();
    setLoaded({ phase: 'done', info, checksum: 'working' });
    if (info) void checksum().then((sha) => setLoaded({ phase: 'done', info, checksum: sha }));
  }

  async function copyValue(what: string, text: string) {
    try {
      await copy(text);
      setCopied(`Copied the ${what}.`);
    } catch {
      setCopied(`Could not copy the ${what}.`);
    }
  }

  const done = loaded?.phase === 'done' ? loaded : null;
  const info = done?.info ?? null;
  const sum = done?.checksum;
  return (
    <Panel title="Software information" className="cl-software">
      <Button aria-expanded={open} onClick={toggle} aria-label={open ? 'Hide software information' : 'Show software information'}>
        {open ? 'Hide' : 'Show'}
      </Button>
      {open && loaded?.phase === 'reading' && <p role="status">Reading…</p>}
      {open && done && !info && <p>Software information is not available for this build.</p>}
      {open && info && (
        <>
          <div role="group" aria-label="Build" className="cl-software__build">
            <dl>
              <dt>Version</dt>
              <dd>{info.build.versionName}</dd>
              <dt>Version code</dt>
              <dd>{info.build.versionCode}</dd>
              <dt>Built</dt>
              <dd>{when(info.build.builtAt)}</dd>
              <dt>Source revision</dt>
              <dd>
                <code>{info.build.revision}</code>{' '}
                {info.build.revision !== 'unknown' && <Button onClick={() => copyValue('revision', info.build.revision)}>Copy revision</Button>}
              </dd>
              <dt>Source tree</dt>
              <dd>{tree(info.build.treeClean)}</dd>
              {info.build.notes.length > 0 && (
                <>
                  <dt>Notes</dt>
                  <dd>{info.build.notes.join('. ')}</dd>
                </>
              )}
              <dt>Signing</dt>
              <dd>{info.build.signed ? 'Signed with the release key' : 'Not signed with the release key'}</dd>
              <dt>Installed package SHA-256</dt>
              <dd>
                {sum === 'working' && <span role="status">Working it out…</span>}
                {sum === null && <span>It could not be worked out on this device.</span>}
                {typeof sum === 'string' && sum !== 'working' && (
                  <>
                    <code>{sum}</code> <Button onClick={() => copyValue('checksum', sum)}>Copy checksum</Button>
                  </>
                )}
              </dd>
            </dl>
            {copied && <p role="status">{copied}</p>}
          </div>
          {info.groups.map((g) => (
            <div key={g.id} className="cl-software__group">
              <h4>
                {g.title} ({g.rows.length})
              </h4>
              <div role="region" aria-label={`${g.title} components`} tabIndex={0} className="cl-software__scroll">
                <ul>
                  {g.rows.map((r) => (
                    <li key={r.identifier || r.name}>
                      <div>
                        <strong>{r.name}</strong> {r.version} · {r.licence}
                        {r.also && <span> · also in {r.also}</span>}
                      </div>
                      <div className="cl-software__id">{r.identifier}</div>
                      {r.note && <div>{r.note}</div>}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </>
      )}
    </Panel>
  );
}
