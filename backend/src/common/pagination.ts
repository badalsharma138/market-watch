import { BadRequestException } from '@nestjs/common';

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;
export const MAX_SEARCH_LENGTH = 64;

/** One page of a longer list, plus what a client needs to ask for the next. */
export interface Page<T> {
  items: T[];
  /** 1-based page number that was returned. */
  page: number;
  /** Page size that was applied. */
  limit: number;
  /** Number of items across all pages (after any search filter). */
  total: number;
  totalPages: number;
  /** True when a later page exists. */
  hasMore: boolean;
}

export interface PageRequest {
  page: number;
  limit: number;
  /** Trimmed search text, or undefined when none was given. */
  search?: string;
}

/**
 * Cuts one page out of an already filtered and ordered list.
 * Asking for a page past the end is not an error: it returns no items.
 */
export function paginate<T>(all: readonly T[], page: number, limit: number): Page<T> {
  const total = all.length;
  const start = (page - 1) * limit;
  return {
    items: all.slice(start, start + limit),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    hasMore: start + limit < total,
  };
}

/**
 * Reads `?page=&limit=&search=` from a query string. Values arrive as text
 * typed by a client, so each one is checked, and a wrong one is answered
 * with HTTP 400 and a message saying what is expected.
 */
export function parsePageRequest(query: Record<string, unknown>): PageRequest {
  const request: PageRequest = {
    page: readPositiveInteger(query.page, 'page', 1, Number.MAX_SAFE_INTEGER),
    limit: readPositiveInteger(query.limit, 'limit', DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE),
  };

  if (query.search !== undefined) {
    if (typeof query.search !== 'string' || query.search.length > MAX_SEARCH_LENGTH) {
      throw new BadRequestException(
        `search must be text of at most ${MAX_SEARCH_LENGTH} characters`,
      );
    }
    const search = query.search.trim();
    if (search) request.search = search;
  }
  return request;
}

function readPositiveInteger(raw: unknown, name: string, fallback: number, max: number): number {
  if (raw === undefined || raw === '') return fallback;
  const value = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    const range = max === Number.MAX_SAFE_INTEGER ? '1 or more' : `between 1 and ${max}`;
    throw new BadRequestException(`${name} must be a whole number, ${range}`);
  }
  return value;
}
