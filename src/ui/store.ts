import { useSyncExternalStore } from 'react';
import {
  type CapturedAccountInput,
  type SidebarPosition,
  type StorageStateV1,
  createEmptyState,
  sanitizeCapturedBatch,
} from '../domain/types';
import { type ImportMode, importBackupState, parseBackupJson } from '../storage/backup';
import { type StorageBackend, createLocalStorageBackend } from '../storage/driver';
import {
  createGroup,
  deleteGroup,
  moveGroup,
  reorderAccounts,
  reorderGroups,
  setAccountNote,
  setGroupExpanded,
  setGroupMembership,
  setSidebarPosition,
  updateGroup,
  upsertCapturedAccounts,
} from '../storage/repo';

type StateTransform = (latest: StorageStateV1) => StorageStateV1;

let fallbackLockChain: Promise<void> = Promise.resolve();

async function withCrossTabLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (locks && typeof locks.request === 'function') {
    return locks.request('tsm_storage_v1_lock', fn);
  }
  const prev = fallbackLockChain;
  let release!: () => void;
  fallbackLockChain = new Promise<void>((r) => {
    release = r;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

export class TsmStore {
  private state: StorageStateV1 = createEmptyState();
  private listeners = new Set<() => void>();
  private backend: StorageBackend;
  private unsubBackend: (() => void) | null = null;
  private captureTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingCaptures: CapturedAccountInput[] = [];
  private writeChain: Promise<void> = Promise.resolve();
  private inFlightWrites = 0;
  private lastWriteError: string | null = null;

  constructor(backend: StorageBackend = createLocalStorageBackend(), initialState?: StorageStateV1) {
    this.backend = backend;
    if (initialState) this.state = initialState;
  }

  async init(): Promise<void> {
    const loaded = await this.backend.get();
    this.state = loaded;
    this.emit();
    this.unsubBackend = this.backend.subscribe((next) => {
      // Suppress self-echoes while local serialized writes are still draining
      if (this.inFlightWrites > 0) return;
      this.state = next;
      this.emit();
    });
  }

  destroy(): void {
    this.flushCaptures();
    this.unsubBackend?.();
    this.unsubBackend = null;
    this.listeners.clear();
  }

  getState = (): StorageStateV1 => this.state;
  getLastWriteError = (): string | null => this.lastWriteError;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  private applyOp(op: StateTransform): void {
    const optimistic = op(this.state);
    if (optimistic === this.state) return;
    this.state = optimistic;
    this.emit();

    this.inFlightWrites++;
    this.writeChain = this.writeChain
      .then(() =>
        withCrossTabLock(async () => {
          const latest = await this.backend.get();
          const merged = op(latest);
          if (merged !== latest) {
            await this.backend.set(merged);
            this.lastWriteError = null;
          }
          if (this.inFlightWrites === 1 && merged !== this.state) {
            this.state = merged;
            this.emit();
          }
        }),
      )
      .catch((err) => {
        this.lastWriteError = err instanceof Error ? err.message : '本地存储写入失败';
      })
      .finally(() => {
        this.inFlightWrites = Math.max(0, this.inFlightWrites - 1);
      });
  }

  /** Wait for all queued storage writes to settle (useful in tests) */
  async flushWrites(): Promise<void> {
    this.flushCaptures();
    await this.writeChain;
  }

  ingestCaptured(inputs: CapturedAccountInput[], immediate = false): void {
    const clean = sanitizeCapturedBatch(inputs);
    if (clean.length === 0) return;
    this.pendingCaptures.push(...clean);
    if (immediate) {
      this.flushCaptures();
      return;
    }
    if (!this.captureTimer) {
      this.captureTimer = setTimeout(() => this.flushCaptures(), 150);
    }
  }

  flushCaptures(): void {
    if (this.captureTimer) {
      clearTimeout(this.captureTimer);
      this.captureTimer = null;
    }
    if (this.pendingCaptures.length === 0) return;
    const batch = this.pendingCaptures.splice(0, this.pendingCaptures.length);
    const now = Date.now();
    this.applyOp((s) => upsertCapturedAccounts(s, batch, now, { onlyCreateFollowing: true }));
  }

  createGroup(input: { name: string; description?: string; listUrl?: string }) {
    // Validate synchronously against current state to throw immediate user feedback
    const preview = createGroup(this.state, input);
    const createdGroup = preview.group;
    this.applyOp((s) => {
      if (s.groups.some((g) => g.id === createdGroup.id)) return s;
      const maxOrder = s.groups.reduce((m, g) => Math.max(m, g.order), -1);
      const nextGroup = { ...createdGroup, order: maxOrder + 1 };
      return {
        ...s,
        groups: [...s.groups, nextGroup],
      };
    });
    return createdGroup;
  }

  updateGroup(groupId: string, patch: { name?: string; description?: string; listUrl?: string }): void {
    const now = Date.now();
    this.applyOp((s) => updateGroup(s, groupId, patch, now));
  }

  deleteGroup(groupId: string): void {
    this.applyOp((s) => deleteGroup(s, groupId));
  }

  reorderGroups(orderedIds: string[]): void {
    this.applyOp((s) => reorderGroups(s, orderedIds));
  }

  moveGroup(groupId: string, dir: -1 | 1): void {
    this.applyOp((s) => moveGroup(s, groupId, dir));
  }

  setGroupMembership(groupId: string, accountId: string, included: boolean): void {
    const now = Date.now();
    this.applyOp((s) => setGroupMembership(s, groupId, accountId, included, now));
  }

  setAccountNote(accountId: string, note: string): void {
    this.applyOp((s) => setAccountNote(s, accountId, note));
  }

  reorderAccounts(orderedIds: string[]): void {
    this.applyOp((s) => reorderAccounts(s, orderedIds));
  }

  setSidebarPosition(pos: SidebarPosition): void {
    this.applyOp((s) => setSidebarPosition(s, pos));
  }

  setGroupExpanded(groupId: string, expanded: boolean): void {
    this.applyOp((s) => setGroupExpanded(s, groupId, expanded));
  }

  toggleGroupExpanded(groupId: string): void {
    const nextExpanded = !this.state.settings.expandedGroupIds.includes(groupId);
    this.setGroupExpanded(groupId, nextExpanded);
  }

  importBackup(jsonText: string, mode: ImportMode): void {
    const incoming = parseBackupJson(jsonText);
    this.applyOp((s) => importBackupState(s, incoming, mode));
  }

  resetAll(): void {
    this.applyOp(() => createEmptyState());
  }
}

export function useTsmState(store: TsmStore): StorageStateV1 {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}
