export interface StorageStatus {
  supported: boolean;
  persisted: boolean | null;
  usage: number | null;
  quota: number | null;
  requested: boolean;
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const mq = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  // iOS Safari legacy
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return mq || iosStandalone;
}

export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const iOSUA = /iPad|iPhone|iPod/.test(ua);
  // iPadOS reports as Mac
  const iPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return iOSUA || iPadOS;
}

export function isSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isSafariEngine = /Safari\//.test(ua) && !/Chrome\//.test(ua) && !/Chromium\//.test(ua) && !/CriOS\//.test(ua) && !/FxiOS\//.test(ua) && !/EdgiOS\//.test(ua);
  return isSafariEngine;
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export async function requestPersistentStorage(): Promise<StorageStatus> {
  const status: StorageStatus = {
    supported: typeof navigator !== 'undefined' && !!navigator.storage,
    persisted: null,
    usage: null,
    quota: null,
    requested: false,
  };

  if (!status.supported || !navigator.storage) return status;

  try {
    if (navigator.storage.persisted) {
      status.persisted = await navigator.storage.persisted();
    }
  } catch {
    // ignore
  }

  try {
    if (navigator.storage.persist && status.persisted === false) {
      status.persisted = await navigator.storage.persist();
      status.requested = true;
    }
  } catch {
    // ignore
  }

  try {
    if (navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      status.usage = typeof est.usage === 'number' ? est.usage : null;
      status.quota = typeof est.quota === 'number' ? est.quota : null;
    }
  } catch {
    // ignore
  }

  return status;
}

export async function refreshStorageEstimate(): Promise<Pick<StorageStatus, 'usage' | 'quota' | 'persisted'>> {
  const out: Pick<StorageStatus, 'usage' | 'quota' | 'persisted'> = { usage: null, quota: null, persisted: null };
  if (typeof navigator === 'undefined' || !navigator.storage) return out;
  try {
    if (navigator.storage.persisted) out.persisted = await navigator.storage.persisted();
  } catch { /* noop */ }
  try {
    if (navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      out.usage = typeof est.usage === 'number' ? est.usage : null;
      out.quota = typeof est.quota === 'number' ? est.quota : null;
    }
  } catch { /* noop */ }
  return out;
}
