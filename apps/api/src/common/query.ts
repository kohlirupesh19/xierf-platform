import { BadRequestException } from '@nestjs/common';

const MAX_PAGE = 100_000;
const MAX_NUMBER_FILTER = 1_000_000;

interface PageRequest {
  page: number;
  limit: number;
  skip: number;
}

function wholeNumber(raw: string | undefined): number | null {
  const value = Math.trunc(Number(raw));
  return raw?.trim() && Number.isFinite(value) ? value : null;
}

/** Unusable values fall back to the first page and the default size instead of failing. */
export function parsePage(
  pageRaw: string | undefined,
  limitRaw: string | undefined,
  sizes: { defaultLimit: number; maxLimit: number },
): PageRequest {
  const page = Math.min(MAX_PAGE, Math.max(1, wholeNumber(pageRaw) ?? 1));
  const limit = Math.min(sizes.maxLimit, Math.max(1, wholeNumber(limitRaw) || sizes.defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

/** A year, volume or issue number; anything that is not a plausible whole number is ignored. */
export function parseNumberFilter(raw: string | undefined): number | undefined {
  const value = Number(raw);
  return raw?.trim() && Number.isInteger(value) && Math.abs(value) <= MAX_NUMBER_FILTER ? value : undefined;
}

/** `undefined` means "no filter"; an unknown value is refused, because ignoring it would widen the result. */
export function parseEnumFilter<T extends Record<string, string>>(
  values: T,
  raw: string | undefined,
  label: string,
): T[keyof T] | undefined {
  const value = raw?.trim();
  if (!value || value === 'ALL') return undefined;
  const match = Object.values(values).find((candidate) => candidate === value);
  if (!match) throw new BadRequestException(`Unknown ${label}.`);
  return match as T[keyof T];
}
