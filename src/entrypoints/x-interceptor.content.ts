import { defineContentScript } from 'wxt/utils/define-content-script';
import {
  TSM_CAPTURE_CHANNEL,
  TSM_READY_CHANNEL,
  extractAccountsFromGraphqlPayload,
  getObservedGraphqlOperation,
} from '../adapters/x-graphql';
import type { CapturedAccountInput } from '../domain/types';

/**
 * Passive read-only observer running in X's MAIN world.
 * Never initiates requests, never mutates responses, never auto-scrolls.
 */
export default defineContentScript({
  matches: ['https://x.com/*', 'https://twitter.com/*'],
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    const win = window as unknown as Record<string, unknown>;
    if (win.__tsmInterceptorInstalled) return;
    win.__tsmInterceptorInstalled = true;

    let contentReady = false;
    let earlyHasFollowing = false;
    const earlyBuffer = new Map<string, CapturedAccountInput>();
    const MAX_EARLY_BUFFER = 200;

    const postBatch = (accounts: CapturedAccountInput[], op?: string) => {
      if (accounts.length === 0) return;
      window.postMessage(
        { source: TSM_CAPTURE_CHANNEL, op, accounts },
        window.location.origin,
      );
    };

    window.addEventListener('message', (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      if ((event.data as { source?: string } | null)?.source === TSM_READY_CHANNEL) {
        contentReady = true;
        if (earlyBuffer.size > 0) {
          postBatch(Array.from(earlyBuffer.values()), earlyHasFollowing ? 'Following' : undefined);
          earlyBuffer.clear();
          earlyHasFollowing = false;
        }
      }
    });

    const emitFromPayload = (payload: unknown, opName: string) => {
      try {
        const accounts = extractAccountsFromGraphqlPayload(payload, opName);
        if (accounts.length === 0) return;
        if (contentReady) {
          postBatch(accounts, opName);
        } else {
          if (opName === 'Following') earlyHasFollowing = true;
          for (const acc of accounts) {
            if (!acc.restId) continue;
            const prev = earlyBuffer.get(acc.restId);
            if (!prev && earlyBuffer.size >= MAX_EARLY_BUFFER) {
              if (!acc.isFollowing) continue;
              const evictKey = Array.from(earlyBuffer.entries()).find(([, v]) => !v.isFollowing)?.[0];
              if (!evictKey) continue;
              earlyBuffer.delete(evictKey);
            }
            earlyBuffer.set(
              acc.restId,
              prev
                ? {
                    restId: acc.restId,
                    handle: acc.handle || prev.handle,
                    displayName: acc.displayName ?? prev.displayName,
                    avatarUrl: acc.avatarUrl ?? prev.avatarUrl,
                    bio: acc.bio ?? prev.bio,
                    isFollowing: Boolean(prev.isFollowing || acc.isFollowing),
                  }
                : acc,
            );
          }
        }
      } catch {
        // Never disrupt host page execution
      }
    };

    const origFetch = window.fetch;
    if (typeof origFetch === 'function') {
      window.fetch = function patchedFetch(input, init) {
        let opName: string | null = null;
        try {
          const url =
            typeof input === 'string'
              ? input
              : input instanceof URL
                ? input.href
                : input?.url ?? '';
          opName = url ? getObservedGraphqlOperation(url) : null;
        } catch {
          opName = null;
        }

        const promise = origFetch.call(this, input, init);
        if (opName) {
          const capturedOp = opName;
          promise
            .then((res) => {
              if (!res.ok) return;
              return res.clone().json().then((json) => emitFromPayload(json, capturedOp));
            })
            .catch(() => {});
        }
        return promise;
      };
    }

    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    const xhrMeta = new WeakMap<XMLHttpRequest, { op: string | null; gen: number }>();

    XMLHttpRequest.prototype.open = function patchedOpen(
      method: string,
      url: string | URL,
      ...rest: unknown[]
    ) {
      try {
        const str = typeof url === 'string' ? url : url instanceof URL ? url.href : String(url ?? '');
        const op = getObservedGraphqlOperation(str);
        const nextGen = (xhrMeta.get(this)?.gen ?? 0) + 1;
        xhrMeta.set(this, { op, gen: nextGen });
      } catch {
        // Never block XHR.open
      }
      return (origOpen as (...args: unknown[]) => void).call(this, method, url, ...rest);
    };

    XMLHttpRequest.prototype.send = function patchedSend(body?: Document | XMLHttpRequestBodyInit | null) {
      const meta = xhrMeta.get(this);
      if (meta?.op) {
        const expectedGen = meta.gen;
        const expectedOp = meta.op;
        this.addEventListener(
          'load',
          () => {
            try {
              const latest = xhrMeta.get(this);
              if (!latest || latest.gen !== expectedGen || !latest.op) return;
              if (this.status < 200 || this.status >= 300) return;
              if (this.responseType === 'json' && this.response) {
                emitFromPayload(this.response, expectedOp);
              } else if (
                (this.responseType === '' || this.responseType === 'text') &&
                typeof this.responseText === 'string'
              ) {
                emitFromPayload(JSON.parse(this.responseText), expectedOp);
              }
            } catch {
              // Ignore non-JSON or aborted responses
            }
          },
          { once: true },
        );
      }
      return origSend.call(this, body);
    };
  },
});
