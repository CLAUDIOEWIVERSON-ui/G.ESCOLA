import dns from 'node:dns/promises';
import net from 'node:net';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserRole } from '@/lib/auth/serverAuth';

export const dynamic = 'force-dynamic';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 3;

function isPrivateOrBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  if (net.isIPv4(clean)) {
    return isPrivateOrBlockedIpv4(clean);
  }
  if (net.isIPv6(clean)) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('::ffff:')) {
      const mapped = clean.slice(7);
      if (net.isIPv4(mapped)) return isPrivateOrBlockedIpv4(mapped);
    }
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true;
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL inválida.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Protocolo não permitido.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Credenciais na URL não são permitidas.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Host não permitido.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('Endereço IP não permitido.');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (!records || records.length === 0) {
      throw new Error('Falha ao resolver host.');
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        throw new Error('Endereço de destino não permitido.');
      }
    }
  } catch (err: any) {
    if (err?.message?.includes('não permitido')) throw err;
    throw new Error('Host inacessível.');
  }

  return parsed;
}

export async function GET(req: NextRequest) {
  try {
    const { user, role } = await getAuthUserRole(req);
    if (!user) {
      return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    }
    if (role === 'aluno') {
      return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 });
    }

    const rawUrl = req.nextUrl.searchParams.get('url')?.trim() || '';
    if (!rawUrl || rawUrl.length > 2048) {
      return NextResponse.json({ error: 'Parâmetro url inválido.' }, { status: 400 });
    }

    let currentUrl = await assertSafePublicUrl(rawUrl);
    let upstream: Response | null = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        upstream = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            Accept: 'image/*,*/*;q=0.8',
          },
        });
      } finally {
        clearTimeout(timeout);
      }

      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) {
          return NextResponse.json({ error: 'Redirecionamento inválido.' }, { status: 400 });
        }
        const nextUrl = new URL(location, currentUrl);
        currentUrl = await assertSafePublicUrl(nextUrl.toString());
        continue;
      }
      break;
    }

    if (!upstream || !upstream.ok) {
      return NextResponse.json(
        { error: `Falha ao carregar imagem (${upstream?.status || 502}).` },
        { status: 502 }
      );
    }

    const contentType = (upstream.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();

    const allowedImageMime =
      contentType.startsWith('image/') && contentType !== 'image/html';
    if (!allowedImageMime) {
      return NextResponse.json(
        { error: 'O recurso informado não é uma imagem válida.' },
        { status: 415 }
      );
    }

    const contentLengthHeader = Number(upstream.headers.get('content-length') || '0');
    if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: 'Imagem excede o limite permitido.' }, { status: 413 });
    }

    const arrayBuffer = await upstream.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: 'Tamanho de imagem inválido.' }, { status: 413 });
    }

    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err: any) {
    const msg = err?.message || 'Erro ao obter imagem.';
    const status =
      msg.includes('inválid') || msg.includes('não permitid') ? 400 : 502;
    return NextResponse.json({ error: msg }, { status });
  }
}
