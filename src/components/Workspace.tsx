'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

export type Profile = {
  id: number;
  name: string;
  email: string;
  avatar: string;
  is_admin: boolean;
  capacity_used: number;
  capacity_max: number;
  image_count: number;
  max_file_size: number;
  role_group: { id: number; name: string } | null;
};

export type AlbumItem = {
  id: number;
  name: string;
  is_public: boolean;
  image_count: number;
  created_at?: number;
};

type WorkspaceValue = {
  profile: Profile | null;
  albums: AlbumItem[];
  loading: boolean;
  refreshProfile: () => Promise<void>;
  refreshAlbums: () => Promise<void>;
  refreshAll: () => Promise<void>;
};

const Ctx = createContext<WorkspaceValue | null>(null);

export function useWorkspace() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}

export function WorkspaceProvider({
  initialProfile,
  initialAlbums,
  children,
}: {
  initialProfile: Profile | null;
  initialAlbums: AlbumItem[];
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(initialProfile);
  const [albums, setAlbums] = useState<AlbumItem[]>(initialAlbums);
  const [loading, setLoading] = useState(false);

  const refreshProfile = useCallback(async () => {
    const res = await fetch('/api/v2/profile', { cache: 'no-store' });
    if (res.status === 401) {
      router.push('/login');
      return;
    }
    const json = await res.json();
    if (json.status === 'success') setProfile(json.data);
  }, [router]);

  const refreshAlbums = useCallback(async () => {
    const res = await fetch('/api/v2/albums', { cache: 'no-store' });
    if (res.status === 401) {
      router.push('/login');
      return;
    }
    const json = await res.json();
    if (json.status === 'success') setAlbums(json.data.data);
  }, [router]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([refreshProfile(), refreshAlbums()]);
    } finally {
      setLoading(false);
    }
  }, [refreshProfile, refreshAlbums]);

  useEffect(() => {
    const onUploaded = () => {
      void refreshProfile();
      void refreshAlbums();
    };
    window.addEventListener('lark:uploaded', onUploaded);
    return () => window.removeEventListener('lark:uploaded', onUploaded);
  }, [refreshProfile, refreshAlbums]);

  const value = useMemo(
    () => ({ profile, albums, loading, refreshProfile, refreshAlbums, refreshAll }),
    [profile, albums, loading, refreshProfile, refreshAlbums, refreshAll],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
