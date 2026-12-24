"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Calculator,
  Check,
  Copy,
  DollarSign,
  ExternalLink,
  Info,
  Minus,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Waves,
} from 'lucide-react';
import { toast } from 'sonner';
import { useI18n } from '@/lib/i18n/LanguageContext';
import { cn } from '@/lib/utils';

type CurrencyCode = 'USD' | 'BRL' | 'EUR' | 'STN';
type QuoteCode = 'BRL' | 'EUR' | 'STN';

interface RatesMap {
  BRL: number;
  EUR: number;
  STN: number;
}

interface RateChange {
  pct: number;
  diff: number;
  high: number;
  low: number;
  prevRate: number;
}

type RatesChangesMap = Partial<Record<QuoteCode, RateChange>>;

interface CachedPayload {
  rates: RatesMap;
  changes?: RatesChangesMap;
  lastUpdate: string | null;
  nextUpdate?: string | null;
  source?: string;
  sourceUrl?: string;
}

const STORAGE_KEY = 'cached_exchange_rates';
const PRESET_AMOUNTS = [1, 10, 50, 100, 500, 1000];

const CURRENCY_META: Record<
  CurrencyCode,
  {
    symbol: string;
    namePt: string;
    nameEn: string;
    shortPt: string;
    shortEn: string;
  }
> = {
  USD: {
    symbol: 'US$',
    namePt: 'Dólar Americano',
    nameEn: 'US Dollar',
    shortPt: 'Dólar',
    shortEn: 'Dollar',
  },
  BRL: {
    symbol: 'R$',
    namePt: 'Real Brasileiro',
    nameEn: 'Brazilian Real',
    shortPt: 'Real',
    shortEn: 'Real',
  },
  EUR: {
    symbol: '€',
    namePt: 'Euro',
    nameEn: 'Euro',
    shortPt: 'Euro',
    shortEn: 'Euro',
  },
  STN: {
    symbol: 'Db',
    namePt: 'Dobra São-Tomense',
    nameEn: 'São Tomé Dobra',
    shortPt: 'Dobra',
    shortEn: 'Dobra',
  },
};

function isValidRates(value: unknown): value is RatesMap {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.BRL === 'number' &&
    Number.isFinite(r.BRL) &&
    r.BRL > 0 &&
    typeof r.EUR === 'number' &&
    Number.isFinite(r.EUR) &&
    r.EUR > 0 &&
    typeof r.STN === 'number' &&
    Number.isFinite(r.STN) &&
    r.STN > 0
  );
}

function isValidChange(value: unknown): value is RateChange {
  if (!value || typeof value !== 'object') return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.pct === 'number' &&
    Number.isFinite(c.pct) &&
    typeof c.diff === 'number' &&
    Number.isFinite(c.diff) &&
    typeof c.high === 'number' &&
    Number.isFinite(c.high) &&
    typeof c.low === 'number' &&
    Number.isFinite(c.low) &&
    typeof c.prevRate === 'number' &&
    Number.isFinite(c.prevRate)
  );
}

function sanitizeChanges(value: unknown): RatesChangesMap {
  if (!value || typeof value !== 'object') return {};
  const raw = value as Record<string, unknown>;
  const result: RatesChangesMap = {};
  for (const code of ['BRL', 'EUR', 'STN'] as QuoteCode[]) {
    if (isValidChange(raw[code])) {
      result[code] = raw[code];
    }
  }
  return result;
}

export default function ExchangeRateTicker() {
  const { language } = useI18n();
  const isPt = language === 'pt';
  const locale = isPt ? 'pt-BR' : 'en-US';

  const [rates, setRates] = useState<RatesMap | null>(null);
  const [changes, setChanges] = useState<RatesChangesMap>({});
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [sourceName, setSourceName] = useState<string>('Wise');
  const [sourceUrl, setSourceUrl] = useState<string>(
    'https://wise.com/br/currency-converter/dolar-hoje'
  );
  const [isCached, setIsCached] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [copiedCode, setCopiedCode] = useState<QuoteCode | null>(null);

  const [showConverter, setShowConverter] = useState(false);
  const [amountInput, setAmountInput] = useState('100');
  const [fromCurrency, setFromCurrency] = useState<CurrencyCode>('USD');
  const [toCurrency, setToCurrency] = useState<CurrencyCode>('BRL');

  const fetchRates = useCallback(async (manual = false) => {
    if (manual) {
      setRefreshing(true);
    }
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);

    try {
      const endpoint = manual
        ? '/api/exchange-rates?refresh=1'
        : '/api/exchange-rates';
      const response = await fetch(endpoint, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      if (!isValidRates(data?.rates)) {
        throw new Error('Invalid rates payload');
      }

      const nextRates: RatesMap = {
        BRL: data.rates.BRL,
        EUR: data.rates.EUR,
        STN: data.rates.STN,
      };
      const nextChanges = sanitizeChanges(data.changes);
      const nextUpdate = data.lastUpdate ? new Date(data.lastUpdate) : null;
      const nextSource =
        typeof data.source === 'string' && data.source ? data.source : 'Wise';
      const nextSourceUrl =
        typeof data.sourceUrl === 'string' && data.sourceUrl
          ? data.sourceUrl
          : 'https://wise.com/br/currency-converter/dolar-hoje';

      setRates(nextRates);
      setChanges(nextChanges);
      setLastUpdate(nextUpdate);
      setSourceName(nextSource);
      setSourceUrl(nextSourceUrl);
      setIsCached(Boolean(data.stale));
      setError(false);

      try {
        const toStore: CachedPayload = {
          rates: nextRates,
          changes: nextChanges,
          lastUpdate: nextUpdate ? nextUpdate.toISOString() : null,
          nextUpdate: data.nextUpdate ?? null,
          source: nextSource,
          sourceUrl: nextSourceUrl,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
      } catch {
        // ignore storage quota / privacy mode errors
      }

      if (manual) {
        toast.success(
          isPt ? 'Cotações atualizadas.' : 'Exchange rates updated.'
        );
      }
    } catch {
      setError(true);
      if (manual) {
        toast.error(
          isPt
            ? 'Não foi possível atualizar as cotações agora.'
            : 'Could not refresh exchange rates right now.'
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
      setRefreshing(false);
    }
  }, [isPt]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CachedPayload;
        if (isValidRates(parsed?.rates)) {
          setRates(parsed.rates);
          if (parsed.changes) {
            setChanges(sanitizeChanges(parsed.changes));
          }
          if (parsed.lastUpdate) {
            setLastUpdate(new Date(parsed.lastUpdate));
          }
          if (parsed.source) {
            setSourceName(parsed.source);
          }
          if (parsed.sourceUrl) {
            setSourceUrl(parsed.sourceUrl);
          }
          setIsCached(true);
          setLoading(false);
        }
      }
    } catch {
      // ignore storage errors
    }

    fetchRates(false);
    const interval = window.setInterval(() => fetchRates(false), 5 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [fetchRates]);

  const formatNumber = useCallback(
    (value: number, digits = 2) =>
      new Intl.NumberFormat(locale, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(value),
    [locale]
  );

  const handleCopy = async (code: QuoteCode, value: number) => {
    const meta = CURRENCY_META[code];
    const formatted = `${meta.symbol} ${formatNumber(value, 4)}`;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedCode(code);
      toast.success(
        isPt
          ? `Cotação ${code} copiada: ${formatted}`
          : `${code} rate copied: ${formatted}`
      );
      window.setTimeout(() => {
        setCopiedCode((curr) => (curr === code ? null : curr));
      }, 1800);
    } catch {
      toast.error(
        isPt ? 'Não foi possível copiar o valor.' : 'Could not copy value.'
      );
    }
  };

  const handleSwapCurrencies = () => {
    setFromCurrency(toCurrency);
    setToCurrency(fromCurrency);
  };

  const parsedAmount = useMemo(() => {
    const normalized = amountInput.replace(/\s/g, '').replace(',', '.');
    const num = Number(normalized);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  }, [amountInput]);

  const conversion = useMemo(() => {
    if (!rates) return null;
    const rateInUsd: Record<CurrencyCode, number> = {
      USD: 1,
      BRL: rates.BRL,
      EUR: rates.EUR,
      STN: rates.STN,
    };
    const unitRate = rateInUsd[toCurrency] / rateInUsd[fromCurrency];
    const result = parsedAmount * unitRate;
    return { unitRate, result };
  }, [rates, fromCurrency, toCurrency, parsedAmount]);

  const movementCommentary = useMemo(() => {
    const brl = changes.BRL;
    const eur = changes.EUR;

    if (!brl) {
      return {
        tone: 'info' as const,
        text: isPt
          ? 'Cotação comercial de referência atualizada; comparativo de variação das últimas 24h temporariamente indisponível.'
          : 'Live mid-market reference rate displayed; 24h variation comparison is temporarily unavailable.',
      };
    }

    const absPct = Math.abs(brl.pct);
    const diffDigits = Math.abs(brl.diff) < 0.01 ? 3 : 2;
    const pctText = `${formatNumber(absPct, 2)}%`;
    const diffText = `R$ ${formatNumber(Math.abs(brl.diff), diffDigits)}`;
    const lowText = `R$ ${formatNumber(brl.low, 2)}`;
    const highText = `R$ ${formatNumber(brl.high, 2)}`;

    let eurClausePt = '';
    let eurClauseEn = '';
    if (eur) {
      const eurAbsPct = formatNumber(Math.abs(eur.pct), 2);
      if (Math.abs(eur.pct) < 0.05) {
        eurClausePt = ' Ante o euro, segue estável.';
        eurClauseEn = ' Flat against the euro.';
      } else if (eur.pct > 0) {
        eurClausePt = ` Ante o euro, avança ${eurAbsPct}%.`;
        eurClauseEn = ` Up ${eurAbsPct}% vs. the euro.`;
      } else {
        eurClausePt = ` Ante o euro, recua ${eurAbsPct}%.`;
        eurClauseEn = ` Down ${eurAbsPct}% vs. the euro.`;
      }
    }

    if (absPct < 0.05) {
      return {
        tone: 'stable' as const,
        text: isPt
          ? `Dólar estável frente ao real nas últimas 24h (${pctText}), oscilando entre ${lowText} e ${highText} sem pressão direcional relevante.${eurClausePt}`
          : `Dollar steady vs. the real over the last 24h (${pctText}), trading between ${lowText} and ${highText} with no strong directional pressure.${eurClauseEn}`,
      };
    }

    if (brl.pct > 0) {
      return {
        tone: 'up' as const,
        text: isPt
          ? `Dólar em alta de ${pctText} (+${diffText}) frente ao real nas últimas 24h, entre ${lowText} e ${highText}, refletindo maior demanda pela moeda americana.${eurClausePt}`
          : `Dollar up ${pctText} (+${diffText}) vs. the real over the last 24h (${lowText}–${highText}), reflecting stronger demand for the US currency.${eurClauseEn}`,
      };
    }

    return {
      tone: 'down' as const,
      text: isPt
        ? `Dólar em queda de ${pctText} (-${diffText}) frente ao real nas últimas 24h, entre ${lowText} e ${highText}, refletindo menor pressão cambial.${eurClausePt}`
        : `Dollar down ${pctText} (-${diffText}) vs. the real over the last 24h (${lowText}–${highText}), reflecting lighter FX pressure.${eurClauseEn}`,
    };
  }, [changes.BRL, changes.EUR, formatNumber, isPt]);

  if (loading && !rates) {
    return (
      <div
        aria-busy="true"
        className="w-full max-w-full min-w-0 bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden"
      >
        <div className="px-4 py-3.5 sm:px-5 border-b border-slate-200/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 animate-pulse" />
            <div className="space-y-1.5">
              <div className="h-4 w-36 bg-slate-100 rounded animate-pulse" />
              <div className="h-3 w-52 bg-slate-100 rounded animate-pulse" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-24 bg-slate-100 rounded-lg animate-pulse" />
            <div className="h-9 w-9 bg-slate-100 rounded-lg animate-pulse" />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200/80">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="px-4 py-4 sm:px-5 space-y-2">
              <div className="h-3 w-28 bg-slate-100 rounded animate-pulse" />
              <div className="h-7 w-32 bg-slate-100 rounded animate-pulse" />
              <div className="h-3 w-24 bg-slate-100 rounded animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!rates) {
    return (
      <div className="w-full max-w-full min-w-0 bg-white border border-slate-200/90 rounded-2xl shadow-xs px-4 py-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center shrink-0">
            <DollarSign size={18} strokeWidth={2.2} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">
              {isPt ? 'Cotação do Dólar' : 'US Dollar Exchange Rates'}
            </h3>
            <p className="text-xs text-slate-500">
              {isPt
                ? 'Cotações temporariamente indisponíveis.'
                : 'Exchange rates are temporarily unavailable.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => fetchRates(true)}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 disabled:opacity-60"
        >
          <RefreshCw size={14} className={cn(refreshing && 'animate-spin')} />
          <span>{isPt ? 'Tentar novamente' : 'Try again'}</span>
        </button>
      </div>
    );
  }

  const quoteEntries: QuoteCode[] = ['BRL', 'EUR', 'STN'];
  const formattedUpdate = lastUpdate
    ? lastUpdate.toLocaleString(locale, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="w-full max-w-full min-w-0 bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 sm:px-5 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 text-emerald-700 flex items-center justify-center shrink-0">
            <DollarSign size={18} strokeWidth={2.25} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold tracking-tight text-slate-900 leading-tight flex items-center gap-1.5">
              <span>{isPt ? 'Cotação do Dólar' : 'US Dollar Exchange Rates'}</span>
              <Waves size={15} className="text-blue-500/80 shrink-0" aria-hidden="true" />
            </h3>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5">
              <span>{isPt ? 'Base 1 USD' : 'Base 1 USD'}</span>
              {formattedUpdate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {isPt
                      ? `Atualizado em ${formattedUpdate}`
                      : `Updated ${formattedUpdate}`}
                  </span>
                </>
              )}
              {(isCached || error) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700 font-medium">
                    {isPt ? 'Cache local' : 'Cached'}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded"
              >
                <span>{sourceName}</span>
                <ExternalLink size={11} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>

        {/* Functional Controls */}
        <div className="flex items-center gap-2 shrink-0 self-start lg:self-center">
          <button
            type="button"
            onClick={() => setShowConverter((prev) => !prev)}
            aria-expanded={showConverter}
            className={cn(
              'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900',
              showConverter
                ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
            )}
          >
            <Calculator size={14} />
            <span>{isPt ? 'Conversor' : 'Converter'}</span>
          </button>

          <button
            type="button"
            onClick={() => fetchRates(true)}
            disabled={refreshing}
            aria-label={isPt ? 'Atualizar cotações' : 'Refresh exchange rates'}
            title={isPt ? 'Atualizar cotações' : 'Refresh exchange rates'}
            className="inline-flex items-center justify-center w-9 h-9 text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 disabled:opacity-60"
          >
            <RefreshCw size={15} className={cn(refreshing && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Primary 3-Column Quote Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200/80">
        {quoteEntries.map((code) => {
          const meta = CURRENCY_META[code];
          const value = rates[code];
          const inverseUsd = 1 / value;
          const isCopied = copiedCode === code;
          const change = changes[code];
          const isFlat = change ? Math.abs(change.pct) < 0.05 : false;
          const isUp = change ? change.pct >= 0.05 : false;

          return (
            <div
              key={code}
              className="px-4 py-4 sm:px-5 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors min-w-0"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
                  <span className="font-mono font-semibold text-slate-700">
                    {code}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">
                    {isPt ? meta.namePt : meta.nameEn}
                  </span>
                  {change && (
                    <span
                      className={cn(
                        'ml-auto sm:ml-1 font-mono tabular-nums font-semibold shrink-0',
                        isFlat
                          ? 'text-slate-500'
                          : isUp
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                      )}
                      title={
                        isPt
                          ? 'Variação nas últimas 24 horas'
                          : '24-hour change'
                      }
                    >
                      {change.pct >= 0.005 ? '+' : ''}
                      {formatNumber(Math.abs(change.pct) < 0.005 ? 0 : change.pct, 2)}%
                    </span>
                  )}
                </div>

                <div className="mt-1 flex items-baseline gap-1.5 min-w-0">
                  <span className="text-sm font-semibold text-slate-500 select-none">
                    {meta.symbol}
                  </span>
                  <span className="text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
                    {formatNumber(value, 4)}
                  </span>
                </div>

                <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
                  1 {code} = US$ {formatNumber(inverseUsd, 4)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleCopy(code, value)}
                aria-label={
                  isPt
                    ? `Copiar cotação de ${meta.namePt}`
                    : `Copy ${meta.nameEn} rate`
                }
                title={isPt ? 'Copiar valor' : 'Copy rate'}
                className={cn(
                  'inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900',
                  isCopied
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-white border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                )}
              >
                {isCopied ? <Check size={15} /> : <Copy size={15} />}
              </button>
            </div>
          );
        })}
      </div>

      {/* Brief 2-line max movement commentary */}
      <div className="px-4 py-2.5 sm:px-5 border-t border-slate-200/80 bg-slate-50/60 flex items-start gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            'mt-0.5 shrink-0',
            movementCommentary.tone === 'up' && 'text-emerald-700',
            movementCommentary.tone === 'down' && 'text-rose-700',
            movementCommentary.tone === 'stable' && 'text-slate-500',
            movementCommentary.tone === 'info' && 'text-slate-400'
          )}
        >
          {movementCommentary.tone === 'up' && <TrendingUp size={15} />}
          {movementCommentary.tone === 'down' && <TrendingDown size={15} />}
          {movementCommentary.tone === 'stable' && <Minus size={15} />}
          {movementCommentary.tone === 'info' && <Info size={15} />}
        </span>
        <p className="text-xs leading-snug text-slate-600 line-clamp-2 min-w-0">
          {movementCommentary.text}
        </p>
      </div>

      {/* Expandable Inline Currency Converter */}
      {showConverter && conversion && (
        <div className="border-t border-slate-200/80 bg-slate-50/70 px-4 py-4 sm:px-5 space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-3 items-end">
            {/* Source Amount & Currency */}
            <div className="grid grid-cols-[minmax(0,1fr)_128px] gap-2">
              <label className="block min-w-0">
                <span className="block text-xs font-semibold text-slate-700 mb-1">
                  {isPt ? 'Valor' : 'Amount'}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^0-9.,]/g, '');
                    setAmountInput(cleaned);
                  }}
                  placeholder="100"
                  className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                />
              </label>

              <label className="block">
                <span className="block text-xs font-semibold text-slate-700 mb-1">
                  {isPt ? 'De' : 'From'}
                </span>
                <select
                  value={fromCurrency}
                  onChange={(e) =>
                    setFromCurrency(e.target.value as CurrencyCode)
                  }
                  className="w-full h-10 px-2.5 bg-white border border-slate-300 rounded-lg text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 cursor-pointer"
                >
                  {(['USD', 'BRL', 'EUR', 'STN'] as CurrencyCode[]).map((c) => (
                    <option key={c} value={c}>
                      {c} · {isPt ? CURRENCY_META[c].shortPt : CURRENCY_META[c].shortEn}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Swap Button */}
            <button
              type="button"
              onClick={handleSwapCurrencies}
              aria-label={isPt ? 'Inverter moedas' : 'Swap currencies'}
              title={isPt ? 'Inverter moedas' : 'Swap currencies'}
              className="inline-flex items-center justify-center h-10 w-full lg:w-10 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 shrink-0"
            >
              <ArrowRightLeft size={16} />
            </button>

            {/* Target Currency & Result */}
            <div className="grid grid-cols-[128px_minmax(0,1fr)] gap-2">
              <label className="block">
                <span className="block text-xs font-semibold text-slate-700 mb-1">
                  {isPt ? 'Para' : 'To'}
                </span>
                <select
                  value={toCurrency}
                  onChange={(e) =>
                    setToCurrency(e.target.value as CurrencyCode)
                  }
                  className="w-full h-10 px-2.5 bg-white border border-slate-300 rounded-lg text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 cursor-pointer"
                >
                  {(['USD', 'BRL', 'EUR', 'STN'] as CurrencyCode[]).map((c) => (
                    <option key={c} value={c}>
                      {c} · {isPt ? CURRENCY_META[c].shortPt : CURRENCY_META[c].shortEn}
                    </option>
                  ))}
                </select>
              </label>

              <div className="min-w-0">
                <span className="block text-xs font-semibold text-slate-700 mb-1">
                  {isPt ? 'Resultado' : 'Converted'}
                </span>
                <div className="h-10 px-3 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-2 min-w-0">
                  <span className="text-xs font-semibold text-slate-500 shrink-0">
                    {CURRENCY_META[toCurrency].symbol}
                  </span>
                  <span className="text-base font-bold font-mono tabular-nums text-emerald-700 truncate">
                    {formatNumber(conversion.result, 2)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Preset Amounts & Exact Unit Rate */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500 mr-1">
                {isPt ? 'Atalhos:' : 'Quick amounts:'}
              </span>
              {PRESET_AMOUNTS.map((preset) => {
                const isActive = parsedAmount === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmountInput(String(preset))}
                    className={cn(
                      'px-2.5 py-1 text-xs font-mono tabular-nums font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900',
                      isActive
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    )}
                  >
                    {new Intl.NumberFormat(locale).format(preset)}
                  </button>
                );
              })}
            </div>

            <p className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
              1 {fromCurrency} = {formatNumber(conversion.unitRate, 4)} {toCurrency}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
