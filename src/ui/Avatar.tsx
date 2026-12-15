import { useState } from 'react';
import type { AccountRecord } from '../domain/types';

function hashTone(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return h % 5;
}

function getInitials(acc: Pick<AccountRecord, 'displayName' | 'handle'>): string {
  const source = (acc.displayName || acc.handle || '?').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function Avatar({
  account,
}: {
  account: Pick<AccountRecord, 'restId' | 'displayName' | 'handle' | 'avatarUrl'>;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const tone = hashTone(account.restId || account.handle);
  const showImg = Boolean(account.avatarUrl && failedUrl !== account.avatarUrl);

  return (
    <span className="tsm-avatar" data-tone={String(tone)} aria-hidden="true">
      {showImg ? (
        <img
          src={account.avatarUrl}
          alt=""
          loading="lazy"
          onError={() => setFailedUrl(account.avatarUrl ?? null)}
        />
      ) : (
        getInitials(account)
      )}
    </span>
  );
}
