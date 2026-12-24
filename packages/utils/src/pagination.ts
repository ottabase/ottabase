/**
 * Standardized Pagination Response Types and Helpers
 *
 * Implements a simplified pagination format for consistent API responses
 * across all OttaBase collection/list endpoints.
 */

import { jsonResponse } from './http-response';

// ============================================================
// Types
// ============================================================

/**
 * Pagination info object with all pagination metadata
 */
export interface Pagination {
    /** Current page number (1-indexed) */
    page: number;
    /** Number of items per page */
    perPage: number;
    /** Total number of items across all pages */
    total: number;
    /** Total number of pages */
    totalPages: number;
    /** URL to next page (null if on last page) */
    next: string | null;
    /** URL to previous page (null if on first page) */
    prev: string | null;
}

/**
 * Paginated API response
 *
 * @example
 * ```typescript
 * const response: PaginatedResponse<User> = {
 *   data: [{ id: 1, name: "John" }],
 *   pagination: {
 *     page: 1,
 *     perPage: 15,
 *     total: 75,
 *     totalPages: 5,
 *     next: "/api/users?page=2&per_page=15",
 *     prev: null
 *   }
 * };
 * ```
 */
export interface PaginatedResponse<T> {
    /** Array of items for the current page */
    data: T[];
    /** Pagination metadata */
    pagination: Pagination;
}

/**
 * Simple pagination result (internal use by OttaORM)
 */
export interface SimplePaginationResult<T> {
    data: T[];
    total: number;
    page: number;
    perPage: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
}

// ============================================================
// Parameters
// ============================================================

/**
 * Default pagination values
 */
export const PAGINATION_DEFAULTS = {
    page: 1,
    perPage: 15,
    maxPerPage: 100,
    order: 'desc' as const,
    orderBy: 'createdAt',
} as const;

/**
 * Raw parameters for pagination queries (optional fields)
 */
export interface PaginationParams {
    /** Page number (1-indexed), defaults to 1 */
    page?: number;
    /** Items per page, defaults to 15 */
    perPage?: number;
    /** Field to sort by */
    orderBy?: string;
    /** Sort direction */
    order?: 'asc' | 'desc';
    /** General search term */
    search?: string;
    /** Additional filter conditions */
    filter?: Record<string, unknown>;
}

/**
 * Parsed pagination parameters with guaranteed values
 * All fields have defaults applied, safe for direct destructuring
 */
export interface ParsedPaginationParams {
    /** Page number (1-indexed), guaranteed >= 1 */
    page: number;
    /** Items per page, guaranteed 1-100 */
    perPage: number;
    /** Field to sort by */
    orderBy: string;
    /** Sort direction */
    order: 'asc' | 'desc';
    /** General search term (empty string if not provided) */
    search: string;
}

export interface ParsePaginationOptions {
    /** Default values to use (merged with PAGINATION_DEFAULTS) */
    defaults?: Partial<ParsedPaginationParams>;
}

/**
 * Parse pagination parameters from URL or request object
 * Returns an object with guaranteed values (defaults applied)
 *
 * @example
 * ```typescript
 * // From URLSearchParams
 * const { page, perPage, orderBy, order } = parsePaginationParams(url.searchParams);
 *
 * // With custom defaults
 * const params = parsePaginationParams(url.searchParams, {
 *   defaults: { perPage: 25, orderBy: "name" }
 * });
 * ```
 */
export function parsePaginationParams(
    source: URLSearchParams | Record<string, string | number | undefined | null>,
    options?: ParsePaginationOptions,
): ParsedPaginationParams {
    const defaults: ParsedPaginationParams = {
        page: options?.defaults?.page ?? PAGINATION_DEFAULTS.page,
        perPage: options?.defaults?.perPage ?? PAGINATION_DEFAULTS.perPage,
        orderBy: options?.defaults?.orderBy ?? PAGINATION_DEFAULTS.orderBy,
        order: options?.defaults?.order ?? PAGINATION_DEFAULTS.order,
        search: options?.defaults?.search ?? '',
    };
    const MAX_PAGE = 1000;
    const { maxPerPage } = PAGINATION_DEFAULTS;

    function parseCount(value: unknown, fallback: number): number {
        const raw = String(value ?? '');
        if (!/^\d+$/.test(raw)) return fallback;
        const parsed = Number(raw);
        return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : fallback;
    }

    function parsePage(value: unknown, fallback: number): number {
        const parsed = parseCount(value, fallback);
        return parsed <= MAX_PAGE ? parsed : fallback;
    }

    /** Asking for more than the most gives the most, however much more was asked for. */
    function parsePerPage(value: unknown): number {
        return Math.min(parseCount(value, defaults.perPage), maxPerPage);
    }

    // Handle URLSearchParams
    if (source instanceof URLSearchParams) {
        const pageStr = source.get('page');
        const perPageStr = source.get('per_page') || source.get('perPage');
        const orderByStr = source.get('sort') || source.get('orderBy') || source.get('order_by');
        const orderStr = source.get('order') || source.get('direction');
        const searchStr = source.get('search') || source.get('q');

        return {
            page: parsePage(pageStr, defaults.page),
            perPage: parsePerPage(perPageStr),
            orderBy: orderByStr || defaults.orderBy,
            order: orderStr === 'asc' || orderStr === 'desc' ? orderStr : defaults.order,
            search: searchStr || defaults.search,
        };
    }

    // Handle plain object
    const orderByValue = source.orderBy ?? source.order_by ?? source.sort;
    const orderValue = source.order ?? source.direction;

    return {
        page: parsePage(source.page, defaults.page),
        perPage: parsePerPage(source.perPage ?? source.per_page),
        orderBy: (orderByValue as string) || defaults.orderBy,
        order: orderValue === 'asc' || orderValue === 'desc' ? orderValue : defaults.order,
        search: (source.search as string) || (source.q as string) || defaults.search,
    };
}

export function parseBoundedInteger(value: unknown, fallback: number, min: number, max: number): number {
    if (value === undefined || value === null || value === '') return fallback;
    const raw = String(value);
    if (!/^-?\d+$/.test(raw)) return fallback;
    const parsed = Number(raw);
    return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

// ============================================================
// Response Builders
// ============================================================

export interface CreatePaginatedResponseOptions<T> {
    /** Array of items for the current page */
    data: T[];
    /** Total number of items across all pages */
    total: number;
    /** Current page number (1-indexed) */
    page: number;
    /** Number of items per page */
    perPage: number;
    /**
     * The address of the list, for the links to the next and the previous page. Pass the request's query with it
     * (`url.pathname + url.search`), and the links keep the search, the filter and the order.
     */
    path: string;
}

/** The links to the pages around this one: the same address, with everything it asks for, at another page. */
export function pageLinks(
    path: string,
    { page, perPage, totalPages }: { page: number; perPage: number; totalPages: number },
): { next: string | null; prev: string | null } {
    const [base, search = ''] = path.split('?');
    const at = (target: number) => {
        const query = new URLSearchParams(search);
        query.delete('perPage');
        query.set('page', String(target));
        query.set('per_page', String(perPage));
        return `${base}?${query}`;
    };
    return {
        next: page < totalPages ? at(page + 1) : null,
        // From past the end, back is the last page that has rows
        prev: page > 1 ? at(Math.min(page - 1, totalPages)) : null,
    };
}

/**
 * Create a paginated response
 *
 * @example
 * ```typescript
 * const shortlinks = await Shortlink.all();
 * const response = createPaginatedResponse({
 *   data: shortlinks.map(s => s.toJson()),
 *   total: 100,
 *   page: 1,
 *   perPage: 15,
 *   path: '/api/shortlinks'
 * });
 * return jsonResponse(response);
 * ```
 */
export function createPaginatedResponse<T>(options: CreatePaginatedResponseOptions<T>): PaginatedResponse<T> {
    const { data, total, page, perPage, path } = options;

    const totalPages = Math.max(1, Math.ceil(total / perPage));
    // The page that was asked for, also when it lies past the end: the rows that come with it are that page's
    const currentPage = Math.max(1, page);

    return {
        data,
        pagination: {
            page: currentPage,
            perPage,
            total,
            totalPages,
            ...pageLinks(path, { page: currentPage, perPage, totalPages }),
        },
    };
}

/**
 * Convert SimplePaginationResult to PaginatedResponse
 * Useful when working with OttaORM's paginate() method
 */
export function toPaginatedResponse<T>(result: SimplePaginationResult<T>, path: string): PaginatedResponse<T> {
    return createPaginatedResponse({
        data: result.data,
        total: result.total,
        page: result.page,
        perPage: result.perPage,
        path,
    });
}

// ============================================================
// HTTP Response Helper
// ============================================================

/**
 * Create an HTTP Response with paginated JSON data
 *
 * @example
 * ```typescript
 * // In Cloudflare Worker or API route:
 * const shortlinks = await Shortlink.all();
 * return paginatedJsonResponse({
 *   data: shortlinks.map(s => s.toJson()),
 *   total: 100,
 *   page: 1,
 *   perPage: 15,
 *   path: '/api/shortlinks'
 * });
 * ```
 */
export function paginatedJsonResponse<T>(
    options: CreatePaginatedResponseOptions<T>,
    status: number = 200,
    init: ResponseInit = {},
): Response {
    // jsonResponse merges through `new Headers()`, so Headers instances and tuple arrays survive.
    return jsonResponse(createPaginatedResponse(options), status, init);
}
