'use client';

import { useEffect } from 'react';
import { isChunkLoadError, tryRecoverChunkLoad } from '@/lib/chunkRecovery';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (isChunkLoadError(error) && tryRecoverChunkLoad()) {
      return;
    }
    if (!isChunkLoadError(error)) {
      console.error('[GlobalError]', error);
    }
  }, [error]);

  return (
    <html lang="pt">
      <body className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-4 font-sans antialiased">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 text-center shadow-lg space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-600 text-xl font-bold">
            !
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900">
              Algo deu errado
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              {error?.message || 'Erro inesperado ao carregar a aplicação.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => reset()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-indigo-700 transition cursor-pointer"
            >
              Tentar novamente
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.location.reload();
                }
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              Recarregar página
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
