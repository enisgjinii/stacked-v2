const formatterCache = new Map<string, Intl.NumberFormat>();

function getFormatter(currencyCode: string, minimumFractionDigits: number, maximumFractionDigits: number) {
  const key = `${currencyCode}:${minimumFractionDigits}:${maximumFractionDigits}`;
  const existing = formatterCache.get(key);

  if (existing) {
    return existing;
  }

  const formatter = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
    minimumFractionDigits,
    maximumFractionDigits,
  });

  formatterCache.set(key, formatter);
  return formatter;
}

export function formatMoney(
  amount: number,
  currencyCode?: string | null,
  options?: {
    minimumFractionDigits?: number;
    maximumFractionDigits?: number;
  },
) {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const minimumFractionDigits = options?.minimumFractionDigits ?? 2;
  const maximumFractionDigits = options?.maximumFractionDigits ?? minimumFractionDigits;
  const normalizedCurrencyCode = (currencyCode ?? '').trim().toUpperCase();

  if (normalizedCurrencyCode) {
    try {
      return getFormatter(
        normalizedCurrencyCode,
        minimumFractionDigits,
        maximumFractionDigits,
      ).format(safeAmount);
    } catch {
      return `${normalizedCurrencyCode} ${safeAmount.toFixed(maximumFractionDigits)}`;
    }
  }

  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits,
    maximumFractionDigits,
  }).format(safeAmount);
}

export function pickCurrencyCode(...currencyCodes: Array<string | null | undefined>) {
  for (const currencyCode of currencyCodes) {
    const normalizedCurrencyCode = (currencyCode ?? '').trim().toUpperCase();
    if (normalizedCurrencyCode) {
      return normalizedCurrencyCode;
    }
  }

  return null;
}
