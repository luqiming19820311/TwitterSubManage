import { type StorageStateV1, STORAGE_KEY, createEmptyState } from '../domain/types';

export interface StorageBackend {
  get(): Promise<StorageStateV1>;
  set(state: StorageStateV1): Promise<void>;
  subscribe(listener: (state: StorageStateV1) => void): () => void;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function normalizeLoadedState(val: unknown): StorageStateV1 | null {
  if (!isPlainObject(val) || val.schemaVersion !== 1) return null;
  if (!isPlainObject(val.accounts) || !Array.isArray(val.groups)) return null;

  const defaults = createEmptyState();
  const rawSettings = isPlainObject(val.settings) ? val.settings : {};
  const rawPro = isPlainObject(val.proGate) ? val.proGate : {};

  const tier =
    rawPro.tier === 'free' || rawPro.tier === 'pro' || rawPro.tier === 'free_dogfood'
      ? rawPro.tier
      : defaults.proGate.tier;

  const validGroupIds = new Set(
    (val.groups as unknown[])
      .map((g) => (isPlainObject(g) && typeof g.id === 'string' ? g.id : ''))
      .filter(Boolean),
  );

  return {
    schemaVersion: 1,
    accounts: val.accounts as StorageStateV1['accounts'],
    groups: val.groups as StorageStateV1['groups'],
    settings: {
      sidebarPosition: rawSettings.sidebarPosition === 'bottom' ? 'bottom' : 'top',
      expandedGroupIds: Array.isArray(rawSettings.expandedGroupIds)
        ? Array.from(
            new Set(
              rawSettings.expandedGroupIds.filter(
                (id): id is string => typeof id === 'string' && validGroupIds.has(id),
              ),
            ),
          )
        : [],
    },
    proGate: {
      tier,
      maxGroups: typeof rawPro.maxGroups === 'number' ? rawPro.maxGroups : null,
      maxNotes: typeof rawPro.maxNotes === 'number' ? rawPro.maxNotes : null,
    },
  };
}

/** Local-only storage backend (D5: chrome.storage.local ONLY, never cloud sync) */
export function createLocalStorageBackend(): StorageBackend {
  return {
    async get(): Promise<StorageStateV1> {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        const raw = await chrome.storage.local.get(STORAGE_KEY);
        const saved = normalizeLoadedState(raw[STORAGE_KEY]);
        if (saved) return saved;
      } else if (typeof window !== 'undefined' && window.localStorage) {
        try {
          const text = window.localStorage.getItem(STORAGE_KEY);
          if (text) {
            const parsed = normalizeLoadedState(JSON.parse(text));
            if (parsed) return parsed;
          }
        } catch {
          // Ignore corrupted fallback localStorage
        }
      }
      return createEmptyState();
    },

    async set(state: StorageStateV1): Promise<void> {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        await chrome.storage.local.set({ [STORAGE_KEY]: state });
      } else if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }
    },

    subscribe(listener: (state: StorageStateV1) => void): () => void {
      if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
        const handler = (
          changes: Record<string, chrome.storage.StorageChange>,
          areaName: string,
        ) => {
          if (areaName !== 'local') return;
          const next = normalizeLoadedState(changes[STORAGE_KEY]?.newValue);
          if (next) listener(next);
        };
        chrome.storage.onChanged.addListener(handler);
        return () => chrome.storage.onChanged.removeListener(handler);
      }
      return () => {};
    },
  };
}
