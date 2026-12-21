'use client';

import { useEffect } from 'react';
import { useUser } from '@/lib/auth/UserContext';
import { PageReloadPrompt } from '@/components/PageReloadPrompt';
import { isChunkLoadError, tryRecoverChunkLoad } from '@/lib/chunkRecovery';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { profile, isAluno } = useUser();
  const isStudentUser = isAluno || profile?.role === 'aluno' || Boolean(profile?.isNifStudent);

  useEffect(() => {
    if (isChunkLoadError(error) && tryRecoverChunkLoad()) {
      return;
    }
    if (!isChunkLoadError(error)) {
      console.error('[DashboardError]', error);
    }
  }, [error]);

  return (
    <PageReloadPrompt
      isStudentUser={isStudentUser}
      onRetry={() => {
        if (isChunkLoadError(error) && typeof window !== 'undefined') {
          window.location.reload();
          return;
        }
        reset();
      }}
    />
  );
}
