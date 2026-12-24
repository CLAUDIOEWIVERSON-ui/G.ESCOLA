import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

type QuoteCode = 'BRL' | 'EUR' | 'STN';

type RateChange = {
  pct: number;
  diff: number;
  high: number;
  low: number;
  prevRate: number;
};

type RatesChangesMap = Partial<Record<QuoteCode, RateChange>>;

type RatesPayload = {
  rates: {
    BRL: number;
    EUR: number;
    STN: number;
  };
  changes?: RatesChangesMap;
  lastUpdate: string | null;
  nextUpdate: string | null;
  source: string;
  sourceUrl: string;
};

const CACHE_TTL_MS = 5 * 60 * 1000;
let cachedPayload: { data: RatesPayload; fetchedAt: number } | null = null;

function isValidRate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

async function fetchWisePair(target: QuoteCode, signal: AbortSignal) {
  const url = `https://wise.com/rates/live?source=USD&target=${target}`;
  const response = await fetch(url, {
    signal,
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Wise HTTP ${response.status} for ${target}`);
  }

  const data = await response.json();
  if (!isValidRate(data?.value)) {
    throw new Error(`Invalid Wise rate for ${target}`);
  }

  const timestamp =
    typeof data.time === 'number' && Number.isFinite(data.time)
      ? data.time
      : null;

  return { value: data.value, timestamp };
}

async function fetchWiseChange(
  target: QuoteCode,
  currentRate: number,
  signal: AbortSignal
): Promise<RateChange | null> {
  try {
    const url = `https://wise.com/rates/history+live?source=USD&target=${target}&length=1&resolution=hourly&unit=day`;
    const response = await fetch(url, {
      signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) return null;

    const raw = await response.json();
    if (!Array.isArray(raw) || raw.length < 2) return null;

    const points = raw
      .filter(
        (item): item is { value: number; time: number } =>
          isValidRate(item?.value) &&
          typeof item?.time === 'number' &&
          Number.isFinite(item.time)
      )
      .sort((a, b) => a.time - b.time);

    if (points.length < 2) return null;

    const prevRate = points[0].value;
    const allValues = [...points.map((p) => p.value), currentRate];
    const high = Math.max(...allValues);
    const low = Math.min(...allValues);
    const diff = currentRate - prevRate;
    const pct = (diff / prevRate) * 100;

    if (!Number.isFinite(pct) || !Number.isFinite(diff)) return null;

    return { pct, diff, high, low, prevRate };
  } catch {
    return null;
  }
}

async function fetchFromWise(signal: AbortSignal): Promise<RatesPayload> {
  const [brl, eur, stn] = await Promise.all([
    fetchWisePair('BRL', signal),
    fetchWisePair('EUR', signal),
    fetchWisePair('STN', signal),
  ]);

  const [brlChange, eurChange, stnChange] = await Promise.all([
    fetchWiseChange('BRL', brl.value, signal),
    fetchWiseChange('EUR', eur.value, signal),
    fetchWiseChange('STN', stn.value, signal),
  ]);

  const changes: RatesChangesMap = {};
  if (brlChange) changes.BRL = brlChange;
  if (eurChange) changes.EUR = eurChange;
  if (stnChange) changes.STN = stnChange;

  const timestamps = [brl.timestamp, eur.timestamp, stn.timestamp].filter(
    (t): t is number => t !== null
  );
  const latestTs = timestamps.length > 0 ? Math.max(...timestamps) : null;

  return {
    rates: {
      BRL: brl.value,
      EUR: eur.value,
      STN: stn.value,
    },
    ...(Object.keys(changes).length > 0 ? { changes } : {}),
    lastUpdate: latestTs ? new Date(latestTs).toISOString() : new Date().toISOString(),
    nextUpdate: null,
    source: 'Wise',
    sourceUrl: 'https://wise.com/br/currency-converter/dolar-hoje',
  };
}

async function fetchFromFallback(signal: AbortSignal): Promise<RatesPayload> {
  const response = await fetch('https://open.er-api.com/v6/latest/USD', {
    signal,
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Fallback HTTP ${response.status}`);
  }

  const raw = await response.json();
  const brl = raw?.rates?.BRL;
  const eur = raw?.rates?.EUR;
  const stn = raw?.rates?.STN;

  if (
    raw?.result !== 'success' ||
    !isValidRate(brl) ||
    !isValidRate(eur) ||
    !isValidRate(stn)
  ) {
    throw new Error('Invalid fallback exchange rate response');
  }

  return {
    rates: {
      BRL: brl,
      EUR: eur,
      STN: stn,
    },
    lastUpdate:
      typeof raw.time_last_update_unix === 'number'
        ? new Date(raw.time_last_update_unix * 1000).toISOString()
        : null,
    nextUpdate:
      typeof raw.time_next_update_unix === 'number'
        ? new Date(raw.time_next_update_unix * 1000).toISOString()
        : null,
    source: 'ExchangeRate-API',
    sourceUrl: 'https://www.exchangerate-api.com/',
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const forceRefresh = searchParams.get('refresh') === '1';

  if (
    !forceRefresh &&
    cachedPayload &&
    Date.now() - cachedPayload.fetchedAt < CACHE_TTL_MS
  ) {
    return NextResponse.json(cachedPayload.data, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900',
      },
    });
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 7000);

  try {
    let payload: RatesPayload;
    try {
      payload = await fetchFromWise(controller.signal);
    } catch {
      payload = await fetchFromFallback(controller.signal);
    }

    cachedPayload = { data: payload, fetchedAt: Date.now() };

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900',
      },
    });
  } catch {
    if (cachedPayload) {
      return NextResponse.json(
        { ...cachedPayload.data, stale: true },
        { status: 200 }
      );
    }
    return NextResponse.json(
      { error: 'Unable to fetch exchange rates' },
      { status: 502 }
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
