'use client';

import { useState, type ReactNode } from 'react';

export function AccountPhoto({ url, fallback, alt = '' }: { url?: string | null; fallback: ReactNode; alt?: string }) {
  const [failed, setFailed] = useState<string>();
  if (!url || url === failed || !/^(https?:\/\/|\/(?!\/))/i.test(url)) return <>{fallback}</>;
  // Profile photos may use signed URLs from the configured storage provider.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} onError={() => setFailed(url)} />;
}
