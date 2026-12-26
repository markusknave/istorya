import { useEffect, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { Format, cancel as cancelBarcodeScan, requestPermissions, scan } from '@tauri-apps/plugin-barcode-scanner';
import QRCode from 'qrcode';
import { api } from '../platform/api';
import type {
  AppSettings,
  LocalSyncProject,
  PairingOffer,
  ProjectSummary,
  RemoteProject,
  SyncBatchItem,
  SyncClientStatus,
  SyncHostStatus,
} from '../platform/types';
import { messageOf } from './format';

interface Props {
  settings: AppSettings;
  refresh: () => Promise<AppSettings>;
}

function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent);
}

function bytes(value: number): string {
  if (value < 1024) {
    return `${value} B`;
  }
  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KiB`;
  }
  return `${(value / (1024 * 1024)).toFixed(1)} MiB`;
}


export function SyncPanel({ settings, refresh }: Props) {
  if (!isTauri()) {
    return (
      <section aria-labelledby="settings-sync">
        <h2 id="settings-sync">Device sync</h2>
        <p className="hint">Device sync is available in the desktop and Android applications.</p>
      </section>
    );
  }
  return isAndroid() ? (
    <ClientSync settings={settings} refresh={refresh} />
  ) : (
    <HostSync refresh={refresh} />
  );
}

function HostSync({ refresh }: { refresh: () => Promise<AppSettings> }) {
  const [status, setStatus] = useState<SyncHostStatus | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [shared, setShared] = useState<string[]>([]);
  const [hostAddress, setHostAddress] = useState('');
  const [offer, setOffer] = useState<PairingOffer | null>(null);
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const [host, library] = await Promise.all([api.syncHostStatus(), api.listProjects()]);
      setStatus(host);
      setProjects(library);
      setShared(host.sharedProjects);
      setHostAddress((current) => current || host.host);
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!offer) {
      setQr('');
      return;
    }
    let active = true;
    void QRCode.toString(JSON.stringify(offer), {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 4,
    })
      .then((svg) => {
        if (active) {
          setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
        }
      })
      .catch(() => {
        if (active) {
          setError('Could not draw the pairing QR code. Copy the pairing link instead.');
        }
      });
    return () => {
      active = false;
    };
  }, [offer]);

  async function saveShared() {
    setBusy(true);
    setError(null);
    try {
      const next = await api.syncSetSharedProjects(shared);
      setStatus(next);
      await refresh();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  async function startPairing() {
    setBusy(true);
    setError(null);
    try {
      const next = await api.syncStartPairing(hostAddress.trim() || undefined);
      setOffer(next);
      setHostAddress(next.host);
      setStatus(await api.syncHostStatus());
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(deviceId: string) {
    setBusy(true);
    try {
      setStatus(await api.syncRevokeDevice(deviceId));
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="settings-sync">
      <h2 id="settings-sync">Device sync</h2>
      {error ? (
        <div className="alert" role="alert">
          {error}
        </div>
      ) : null}
      <p className="hint">
        {status
          ? `Host listening on ${status.host}:${status.port}. Pairing uses a private certificate pinned in the QR code.`
          : 'Starting the local sync host.'}
      </p>

      <fieldset className="field-group">
        <legend>Projects shared with paired devices</legend>
        {projects.length === 0 ? <p className="hint">No projects in this library.</p> : null}
        {projects.map((project) => (
          <label key={project.id} className="checkbox-row">
            <input
              type="checkbox"
              checked={shared.includes(project.id)}
              onChange={(event) =>
                setShared((current) =>
                  event.target.checked
                    ? [...current, project.id]
                    : current.filter((id) => id !== project.id),
                )
              }
            />
            <span>{project.title}</span>
          </label>
        ))}
        <button type="button" className="button button-small" onClick={() => void saveShared()} disabled={busy}>
          Save shared projects
        </button>
      </fieldset>

      <label className="field">
        <span>Host address shown in the pairing link</span>
        <input
          type="text"
          value={hostAddress}
          onChange={(event) => setHostAddress(event.target.value)}
          spellCheck={false}
          placeholder={status?.host ?? '192.168.1.100'}
        />
      </label>
      <p className="hint">
        Use the Wi-Fi or Ethernet address when the phone is on the same network. Istorya skips VPN and
        virtual adapter addresses automatically.
      </p>
      <div className="row-actions">
        <button type="button" className="button" onClick={() => void startPairing()} disabled={busy}>
          Start pairing
        </button>
      </div>

      {offer ? (
        <div className="sync-pairing">
          {qr ? <img className="sync-qr" src={qr} alt="Pairing QR code" /> : null}
          <div className="sync-pairing-copy">
            <p>
              Expires {new Date(offer.expiresAt).toLocaleTimeString()}. Scan this code on the Android
              device, or paste the pairing link.
            </p>
            <textarea className="sync-payload" readOnly value={JSON.stringify(offer)} />
            <p className="hint">
              The pairing link includes the host certificate. Treat it like a temporary password.
            </p>
          </div>
        </div>
      ) : null}

      <h3>Paired devices</h3>
      {status && status.pairedDevices.length > 0 ? (
        <ul className="sync-devices">
          {status.pairedDevices.map((device) => (
            <li key={device.id}>
              <span>
                {device.name} · paired {new Date(device.pairedAt).toLocaleDateString()}
              </span>
              <button
                type="button"
                className="button button-small button-danger"
                onClick={() => void revoke(device.id)}
                disabled={busy}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">No paired devices.</p>
      )}
    </section>
  );
}

function ClientSync({ settings, refresh }: { settings: AppSettings; refresh: () => Promise<AppSettings> }) {
  const [status, setStatus] = useState<SyncClientStatus | null>(null);
  const [remote, setRemote] = useState<RemoteProject[]>([]);
  const [local, setLocal] = useState<LocalSyncProject[]>([]);
  const [allProjects, setAllProjects] = useState<ProjectSummary[]>([]);
  const [payload, setPayload] = useState('');
  const [linkLocal, setLinkLocal] = useState('');
  const [linkRemote, setLinkRemote] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [results, setResults] = useState<SyncBatchItem[]>([]);

  async function load() {
    try {
      const current = await api.syncClientStatus();
      setStatus(current);
      setAllProjects(await api.listProjects());
      if (current.paired) {
        const [remoteProjects, localProjects] = await Promise.all([
          api.syncRemoteProjects(),
          api.syncLocalProjects(),
        ]);
        setRemote(remoteProjects);
        setLocal(localProjects);
      } else {
        setRemote([]);
        setLocal([]);
      }
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('qr-scanning', scanning);
    return () => {
      document.documentElement.classList.remove('qr-scanning');
    };
  }, [scanning]);

  async function pair(text: string) {
    if (!text.trim()) {
      setError('Paste a pairing link or scan a QR code.');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await api.syncPair(
        text.trim(),
        /Android/i.test(navigator.userAgent) ? 'Android device' : 'Device',
      );
      setStatus(result.status);
      setRemote(result.projects);
      setPayload('');
      await refresh();
      let items: SyncBatchItem[] = [];
      let syncFailure: string | null = null;
      try {
        items = await api.syncAll();
        setResults(items);
      } catch (failure) {
        syncFailure = messageOf(failure);
      }
      await load();
      if (syncFailure) {
        setError(`Paired, but the first sync failed: ${syncFailure}`);
      } else {
        setMessage(
          items.length === 0
            ? 'Paired. No desktop stories were available to sync yet.'
            : `Paired and synced ${items.length} storie${items.length === 1 ? '' : 's'}.`,
        );
      }
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  async function scanPairing() {
    setError(null);
    setMessage(null);
    setScanning(true);
    try {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      const permission = await requestPermissions();
      if (permission !== 'granted') {
        setError('Camera permission was not granted. Paste the pairing link instead.');
        return;
      }
      // The Android plugin fills a QR-only request with format 0, which makes
      // ML Kit throw. Pass every other supported format so the plugin builds a
      // nonzero format list and still adds QR_CODE itself.
      const result = await scan({
        windowed: true,
        formats: [
          Format.UPC_A,
          Format.UPC_E,
          Format.EAN8,
          Format.EAN13,
          Format.Code39,
          Format.Code93,
          Format.Code128,
          Format.Codabar,
          Format.ITF,
          Format.Aztec,
          Format.DataMatrix,
          Format.PDF417,
        ],
      });
      setScanning(false);
      await pair(result.content);
    } catch (failure) {
      const text = messageOf(failure);
      if (!/cancel/i.test(text)) {
        setError(`${text} Paste the pairing link instead.`);
      }
    } finally {
      setScanning(false);
    }
  }

  async function unpair() {
    if (!window.confirm('Remove this desktop pairing? The local projects stay on this device.')) {
      return;
    }
    setBusy(true);
    try {
      await api.syncUnpair();
      setStatus({ paired: false, server: null, deviceName: null });
      setRemote([]);
      setLocal([]);
      await refresh();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  async function download(remoteId: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await api.syncDownloadProject(remoteId);
      setMessage(`Downloaded ${result.manifest.title} to ${result.path}. It is in the library now.`);
      await load();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  async function link(direction: 'pull' | 'push') {
    if (!linkLocal || !linkRemote) {
      setError('Choose a local and a desktop project.');
      return;
    }
    const warning =
      direction === 'pull'
        ? 'Replace the local project with the desktop copy? The previous local copy is preserved as a backup.'
        : 'Replace the desktop project with the local copy? The previous desktop copy is preserved as a backup.';
    if (!window.confirm(warning)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const outcome = await api.syncLinkProject(linkLocal, linkRemote, direction);
      setMessage(outcome.message);
      await load();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  async function syncAll() {
    setBusy(true);
    setError(null);
    try {
      const items = await api.syncAll();
      setResults(items);
      const conflicts = items.filter((item) => item.conflictPath).length;
      setMessage(
        items.length === 0
          ? 'No linked projects to sync.'
          : `Checked ${items.length} project${items.length === 1 ? '' : 's'}${conflicts ? `, ${conflicts} conflict copy kept` : ''}.`,
      );
      await load();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  const linkedPaths = new Set(local.map((item) => item.path));
  const unlinked = allProjects.filter((project) => !linkedPaths.has(project.path));

  return (
    <>
    <section aria-labelledby="settings-sync">
      <h2 id="settings-sync">Desktop sync</h2>
      {error ? (
        <div className="alert" role="alert">
          {error}
        </div>
      ) : null}
      {message ? <p className="hint" role="status">{message}</p> : null}

      {status?.paired ? (
        <>
          <p className="hint">
            Paired with {status.server}. This device is {settings.syncDeviceName ?? 'linked'}.
          </p>
          <div className="row-actions">
            <button type="button" className="button" onClick={() => void syncAll()} disabled={busy}>
              Sync now
            </button>
            <button type="button" className="button button-quiet" onClick={() => void unpair()} disabled={busy}>
              Unpair
            </button>
          </div>

          {results.length > 0 ? (
            <ul className="sync-results">
              {results.map((item) => (
                <li key={item.path}>
                  <strong>{item.title}</strong>
                  <span>{item.error ?? item.message ?? item.status}</span>
                  {item.conflictPath ? <code>{item.conflictPath}</code> : null}
                </li>
              ))}
            </ul>
          ) : null}

          <h3>Linked projects</h3>
          {local.length === 0 ? <p className="hint">No linked projects yet.</p> : null}
          <ul className="sync-devices">
            {local.map((project) => (
              <li key={project.path}>
                <span>
                  {project.title} · last sync {new Date(project.lastSyncedAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>

          <h3>Desktop projects</h3>
          {remote.length === 0 ? <p className="hint">The desktop shares no projects yet.</p> : null}
          <ul className="sync-devices">
            {remote.map((project) => (
              <li key={project.projectId}>
                <span>
                  {project.title} · {bytes(project.size)} · {new Date(project.updatedAt).toLocaleDateString()}
                </span>
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => void download(project.projectId)}
                  disabled={busy}
                >
                  Download
                </button>
              </li>
            ))}
          </ul>

          <h3>Link an existing local project</h3>
          <div className="sync-link-row">
            <label className="field">
              <span>Local project</span>
              <select value={linkLocal} onChange={(event) => setLinkLocal(event.target.value)}>
                <option value="">Choose a local project</option>
                {unlinked.map((project) => (
                  <option key={project.path} value={project.path}>
                    {project.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Desktop project</span>
              <select value={linkRemote} onChange={(event) => setLinkRemote(event.target.value)}>
                <option value="">Choose a desktop project</option>
                {remote.map((project) => (
                  <option key={project.projectId} value={project.projectId}>
                    {project.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="row-actions">
            <button type="button" className="button button-small button-quiet" onClick={() => void link('pull')} disabled={busy}>
              Use desktop copy
            </button>
            <button type="button" className="button button-small button-quiet" onClick={() => void link('push')} disabled={busy}>
              Replace desktop copy
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="hint">
            Scan the QR code from the desktop Settings screen, or paste its pairing link.
          </p>
          <div className="row-actions">
            <button type="button" className="button" onClick={() => void scanPairing()} disabled={busy}>
              Scan QR code
            </button>
          </div>
          <label className="field">
            <span>Pairing link</span>
            <textarea
              value={payload}
              onChange={(event) => setPayload(event.target.value)}
              rows={5}
              spellCheck={false}
              placeholder='{"version":1,"host":"..."}'
            />
          </label>
          <button type="button" className="button" onClick={() => void pair(payload)} disabled={busy}>
            Pair device
          </button>
        </>
      )}
    </section>
    {scanning ? (
      <div className="qr-scanner-overlay" role="dialog" aria-modal="true" aria-label="Scan pairing QR code">
        <p className="qr-scanner-prompt">Point the camera at the pairing QR code on the desktop.</p>
        <div className="qr-scanner-frame" aria-hidden="true" />
        <button
          type="button"
          className="button qr-scanner-cancel"
          onClick={() => void cancelBarcodeScan().catch(() => undefined)}
        >
          Cancel
        </button>
      </div>
    ) : null}
    </>
  );
}
