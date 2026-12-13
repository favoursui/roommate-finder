'use client';

import { useState, type ReactNode } from 'react';

export function AccountPhoto({ url, fallback, alt = '' }: { url?: string | null; fallback: ReactNode; alt?: string }) {
  const [failed, setFailed] = useState<string>();
  if (!url || url === failed || !/^(https?:\/\/|\/(?!\/))/i.test(url)) return <>{fallback}</>;
  // Profile photos may use signed URLs from the configured storage provider.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} onError={() => setFailed(url)} />;
}

export function DashboardAvatar({ variant, name, url, chat = false }: {
  variant: 'seeker' | 'lister';
  name: string;
  url?: string | null;
  chat?: boolean;
}) {
  const style = variant === 'lister' ? 'lister-avatar' : 'dashboard-avatar';
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return <span className={chat ? `${style} chat-avatar` : style} data-asset-slot={chat ? 'profile-image' : undefined} aria-hidden={chat || undefined}>
    <AccountPhoto url={url} fallback={initials} />
  </span>;
}
