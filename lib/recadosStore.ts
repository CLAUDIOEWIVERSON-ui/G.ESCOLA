import { supabaseAdmin, isSupabaseAdminConfigured } from '@/lib/supabase/admin';
import { supabase as clientSupabase } from '@/lib/supabase/client';

export const RECADOS_BUCKET_NAME = 'recados';
export const RECADOS_INDEX_FILE_PATH = '_index.json';
export const SYSTEM_COMPLETION_SENDER_ID = '00000000-0000-4000-8000-000000000001';
export const SYSTEM_COMPLETION_SENDER_NAME = 'Coordenação Acadêmica';

export interface RecadoRecord {
  id: string;
  turma_id: string;
  aluno_id: string;
  sender_id: string;
  sender_name: string;
  titulo: string;
  mensagem: string;
  lido: boolean;
  lido_em: string | null;
  created_at: string;
}

export function isMissingRecadosTableError(err: any): boolean {
  const msg = `${err?.message || ''} ${err?.details || ''} ${err?.hint || ''}`.toLowerCase();
  return (
    err?.code === '42P01' ||
    err?.code === 'PGRST205' ||
    msg.includes('recados_alunos') ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}

function getStorageClient() {
  return isSupabaseAdminConfigured() ? supabaseAdmin : clientSupabase;
}

export async function ensureRecadosStorageBucket() {
  try {
    const client = getStorageClient();
    const { data: buckets } = await client.storage.listBuckets();
    if (!buckets?.some((b) => b.name === RECADOS_BUCKET_NAME)) {
      await client.storage.createBucket(RECADOS_BUCKET_NAME, { public: false });
    }
  } catch {
    // Ignore if bucket already exists or cannot be listed
  }
}

export async function readStorageRecados(): Promise<RecadoRecord[]> {
  try {
    await ensureRecadosStorageBucket();
    const client = getStorageClient();
    const { data, error } = await client.storage
      .from(RECADOS_BUCKET_NAME)
      .download(RECADOS_INDEX_FILE_PATH);
    if (error || !data) return [];
    const text = await data.text();
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function writeStorageRecados(records: RecadoRecord[]): Promise<void> {
  await ensureRecadosStorageBucket();
  const client = getStorageClient();
  const payload = JSON.stringify(records);
  const blob = new Blob([payload], { type: 'application/json' });
  const { error } = await client.storage
    .from(RECADOS_BUCKET_NAME)
    .upload(RECADOS_INDEX_FILE_PATH, blob, { upsert: true, contentType: 'application/json' });
  if (error) {
    throw new Error(error.message || 'Falha ao salvar recados no armazenamento.');
  }
}
