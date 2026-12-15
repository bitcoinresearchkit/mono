// Auto-generated Bitview JavaScript client core
// Do not edit manually

/**
 * Each date-based index's buckets as [unit, size, phase]: bucket i starts i * size - phase units
 * after 2009-01-01 UTC, except that a month calendar's bucket 0 starts at January 2009.
 * @type {ReadonlyMap<string, readonly ['second' | 'day' | 'month', number, number]>}
 */
const _CALENDARS = new Map([
  ['minute10', ['second', 600, 0]],
  ['minute30', ['second', 1800, 0]],
  ['hour1', ['second', 3600, 0]],
  ['hour4', ['second', 14400, 0]],
  ['hour12', ['second', 43200, 0]],
  ['day1', ['day', 1, 0]],
  ['day3', ['day', 3, 1]],
  ['week1', ['day', 7, 3]],
  ['month1', ['month', 1, 0]],
  ['month3', ['month', 3, 0]],
  ['month6', ['month', 6, 0]],
  ['year1', ['month', 12, 0]],
  ['year10', ['month', 120, 108]],
]);

/**
 * Each address type's payload length in bytes.
 * @type {ReadonlyMap<string, number>}
 */
const _ADDRESS_PAYLOAD_LENGTHS = new Map([
  ['p2pk65', 65],
  ['p2pk33', 33],
  ['p2pkh', 20],
  ['p2sh', 20],
  ['p2wpkh', 20],
  ['p2wsh', 32],
  ['p2tr', 32],
  ['p2a', 2],
]);

/** Where a series response keeps its keys as sent (`_camelKeys`'s `keep`): its values. */
const _SERIES_KEEP = { "data": true };

/** @import { _MemEntry, AddressOutputType, BitviewClient, BitviewClientOptions, ClientFetchOptions, DateSeriesData, DateSeriesEndpoint, DateSeriesFetchArg, DateRangeBuilder, DateSkippedBuilder, ErrorCode, ErrorDetail, Frozen, Index, SeriesData } from './index.js' */

const _isBrowser = typeof window !== 'undefined' && 'caches' in window;
const _runIdle = (/** @type {VoidFunction} */ fn) => (globalThis.requestIdleCallback ?? setTimeout)(fn);
const _defaultBrowserCacheName = '__BRK_CLIENT__';
const _DEFAULT_MEM_CACHE_SIZE = 1000;
/** How long a server that is gone is passed over: a misconfigured `bitview-origin` costs at most
 * one retried request per period, and a restarted server is taken back after it. */
const _REFUSE_MS = 600_000;
/** A cache may reuse an `immutable` answer unasked: its server's name is neither followed nor expected. */
const _cacheKeeps = (/** @type {Headers} */ headers) =>
  !!(headers.get('CDN-Cache-Control') ?? headers.get('Cache-Control'))?.includes('immutable');
/** A failed GET's first wait before it's asked again (doubling after), and how long after the call a retry may start. */
const _RETRY_FIRST_MS = 1_000;
const _RETRY_WITHIN_MS = 60_000;

/**
 * Resolves after `ms` or as the device comes back online, whichever is first, or rejects with the signal's reason
 * once it aborts. Whichever ends it removes the others.
 * @param {number} ms
 * @param {AbortSignal} [signal]
 * @returns {Promise<void>}
 */
const _sleep = (ms, signal) => new Promise((resolve, reject) => {
  signal?.throwIfAborted();
  const end = (/** @type {VoidFunction} */ settle) => () => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    globalThis.removeEventListener?.('online', wake);
    settle();
  };
  const wake = end(resolve);
  const abort = end(() => reject(signal?.reason));
  const timer = setTimeout(wake, ms);
  signal?.addEventListener('abort', abort, { once: true });
  globalThis.addEventListener?.('online', wake, { once: true });
});

/** @type {Map<string, string>} */
const _camelNames = new Map();
/** `tx_count` → `txCount`; `avgFee_0` and `24h` stay as they are. @param {string} key */
const _camelName = (key) => {
  let name = _camelNames.get(key);
  if (name === undefined) {
    name = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
    _camelNames.set(key, name);
  }
  return name;
};

/**
 * `getJson`'s body reader: the JSON, its field names camelCased (map keys as `keep` says). A 204
 * (no content) fails, or reads as `null` if `orNull`.
 * @param {*} keep
 * @param {boolean} [orNull]
 */
const _readJson = (keep, orNull) => async (/** @type {Response} */ res) => {
  if (res.status !== 204) return _camelKeys(await res.json(), keep);
  if (orNull) return null;
  throw new BitviewError(`${res.url}: 204, no content`, 204);
};

/**
 * Freezes a parsed value and everything in it, once, before the memory cache shares it: every
 * caller with the same body reader and schema gets the same object. Typed arrays (byte bodies) can't
 * be frozen and stay as they are; strings already can't change.
 * @template T
 * @param {T} value
 * @returns {T}
 */
const _deepFreeze = (value) => {
  if (value === null || typeof value !== 'object' || ArrayBuffer.isView(value) || Object.isFrozen(value)) return value;
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) _deepFreeze(value[i]);
  } else {
    for (const key in value) _deepFreeze(/** @type {Record<string, unknown>} */ (value)[key]);
  }
  return value;
};

/**
 * A response with camelCase field names, renamed once after parsing. `keep` says where the schema
 * has maps, whose keys are data and stay as sent with everything under them: `true` for the whole
 * value, or the fields (by wire name) that hold one; omitted, every key is a field name.
 * @param {*} value
 * @param {*} [keep]
 */
const _camelKeys = (value, keep) => {
  if (keep === true || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    // A series' values are numbers: nothing to rename, no call each (thousands a response, an engine without a JIT).
    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      if (item !== null && typeof item === 'object') value[i] = _camelKeys(item, keep);
    }
    return value;
  }
  let renamed = false;
  for (const key in value) {
    if (key.includes('_')) { renamed = true; break; }
  }
  if (!renamed) {
    for (const key in value) value[key] = _camelKeys(value[key], keep?.[key]);
    return value;
  }
  /** @type {Record<string, *>} */
  const out = {};
  for (const key in value) out[_camelName(key)] = _camelKeys(value[key], keep?.[key]);
  return out;
};

/**
 * @param {string|boolean|undefined} option
 * @returns {Promise<Cache | null>}
 */
const _openBrowserCache = (option) => {
  if (!_isBrowser || option === false) return Promise.resolve(null);
  const name = typeof option === 'string' ? option : _defaultBrowserCacheName;
  return caches.open(name).catch(() => null);
};

/**
 * @param {string} url
 * @returns {URL}
 */
const _parseBaseUrl = (url) => new URL(url, typeof location === 'undefined' ? undefined : location.href);

/**
 * A failed request: the HTTP status and the server's error code and message, when it sent them.
 */
class BitviewError extends Error {
  /**
   * @param {string} message
   * @param {number} [status]
   * @param {ErrorCode} [code]
   */
  constructor(message, status, code) {
    super(message);
    this.name = 'BitviewError';
    this.status = status;
    this.code = code;
  }
}

/**
 * The server's error body as a `BitviewError`; a body this client can't read keeps its text.
 * @param {Response} res
 * @returns {Promise<BitviewError>}
 */
const _responseError = async (res) => {
  const text = await res.text().catch(() => '');
  /** @type {Partial<ErrorDetail> | undefined} */
  let detail;
  try {
    detail = JSON.parse(text)?.error;
  } catch {}
  const message = typeof detail?.message === 'string' ? detail.message : text || `HTTP ${res.status}`;
  return new BitviewError(message, res.status, detail?.code);
};

// Date conversion, mirroring the server's indexes (`_CALENDARS`): UTC, from 2009-01-01.
const _EPOCH_MS = 1230768000000;
const _UNIT_MS = { second: 1000, day: 86400000 };

/** @param {string} index */
const _calendar = (index) => {
  const calendar = _CALENDARS.get(index);
  if (!calendar) throw new Error(`${index} is not a date-based index`);
  return calendar;
};

/**
 * The UTC start of bucket `i`; throws for an index without a date calendar.
 * @param {Index} index
 * @param {number} i
 * @returns {globalThis.Date}
 */
function indexToDate(index, i) {
  const [unit, size, phase] = _calendar(index);
  if (unit === 'month') return new Date(Date.UTC(2009, i === 0 ? 0 : i * size - phase, 1));
  return new Date(_EPOCH_MS + (i * size - phase) * _UNIT_MS[unit]);
}

/**
 * The floor index (latest index whose date is <= the given date).
 * Throws for dates before the index's first date (2009-01-01; day3's is 2008-12-31, week1's 2008-12-29).
 * @param {Index} index
 * @param {globalThis.Date} d
 * @returns {number}
 */
function dateToIndex(index, d) {
  const ms = d.getTime(), first = indexToDate(index, 0);
  if (!(ms >= first.getTime())) throw new RangeError(`Date is before the first ${index} date (${first.toISOString().slice(0, 10)})`);
  const [unit, size, phase] = _calendar(index);
  if (unit === 'month') return Math.floor(((d.getUTCFullYear() - 2009) * 12 + d.getUTCMonth() + phase) / size);
  return Math.floor((ms - _EPOCH_MS + phase * _UNIT_MS[unit]) / (size * _UNIT_MS[unit]));
}

/**
 * @template T
 * @param {SeriesData<T>} raw
 * @returns {DateSeriesData<T>}
 */
function _wrapSeriesData(raw) {
  const { index, start, end, data } = raw;
  const _dateBased = _CALENDARS.has(index);
  return /** @type {DateSeriesData<T>} */ ({
    ...raw,
    isDateBased: _dateBased,
    indexes() {
      /** @type {number[]} */
      const result = new Array(end - start);
      for (let i = 0; i < result.length; i++) result[i] = start + i;
      return result;
    },
    keys() {
      return this.indexes();
    },
    entries() {
      /** @type {Array<[number, Frozen<T>]>} */
      const result = new Array(data.length);
      for (let i = 0; i < data.length; i++) result[i] = [start + i, data[i]];
      return result;
    },
    toMap() {
      /** @type {Map<number, Frozen<T>>} */
      const map = new Map();
      for (let i = 0; i < data.length; i++) map.set(start + i, data[i]);
      return map;
    },
    *[Symbol.iterator]() {
      for (let i = 0; i < data.length; i++) yield /** @type {[number, Frozen<T>]} */ ([start + i, data[i]]);
    },
    // DateSeriesData methods (only meaningful for date-based indexes)
    dates() {
      /** @type {globalThis.Date[]} */
      const result = [];
      for (let i = start; i < end; i++) result.push(indexToDate(index, i));
      return result;
    },
    dateEntries() {
      /** @type {Array<[globalThis.Date, Frozen<T>]>} */
      const result = [];
      for (let i = 0; i < data.length; i++) result.push([indexToDate(index, start + i), data[i]]);
      return result;
    },
    toDateMap() {
      /** @type {Map<globalThis.Date, Frozen<T>>} */
      const map = new Map();
      for (let i = 0; i < data.length; i++) map.set(indexToDate(index, start + i), data[i]);
      return map;
    },
  });
}


/**
 * @template T
 * @param {BitviewClient} client
 * @param {string} name
 * @param {Index} index
 * @returns {DateSeriesEndpoint<T>}
 */
function _endpoint(client, name, index) {
  const path = `/api/series/${encodeURIComponent(name)}/${index}`;

  /**
   * Counted selections send `limit`: the server ends them after resolving a negative start.
   * @param {{ start?: number, end?: number, limit?: number }} range
   * @param {string} [format]
   * @returns {string}
   */
  const buildPath = ({ start, end, limit }, format) => {
    const params = new URLSearchParams();
    if (start !== undefined) params.set('start', String(start));
    if (end !== undefined) params.set('end', String(end));
    if (limit !== undefined) params.set('limit', String(limit));
    if (format) params.set('format', format);
    const query = params.toString();
    return query ? `${path}?${query}` : path;
  };

  /**
   * @param {{ start?: number, end?: number, limit?: number }} range
   * @returns {DateRangeBuilder<T>}
   */
  const rangeBuilder = (range) => ({
    fetch(arg, options) { return client._fetchSeriesData(buildPath(range), arg, options); },
    fetchCsv(options) { return client.getText(buildPath(range, 'csv'), options); },
    then(resolve, reject) { return this.fetch().then(resolve, reject); },
  });

  /**
   * @param {number} start
   * @returns {DateSkippedBuilder<T>}
   */
  const skippedBuilder = (start) => ({
    take(n) { return rangeBuilder({ start, limit: n }); },
    fetch(arg, options) { return client._fetchSeriesData(buildPath({ start }), arg, options); },
    fetchCsv(options) { return client.getText(buildPath({ start }, 'csv'), options); },
    then(resolve, reject) { return this.fetch().then(resolve, reject); },
  });

  /** @type {DateSeriesEndpoint<T>} */
  const endpoint = {
    get(idx) {
      if (idx instanceof Date) idx = dateToIndex(index, idx);
      return rangeBuilder({ start: idx, limit: 1 });
    },
    slice(start, end) {
      if (start instanceof Date) start = dateToIndex(index, start);
      if (end instanceof Date) end = dateToIndex(index, end);
      return rangeBuilder({ start, end });
    },
    first(n) { return rangeBuilder({ end: n }); },
    last(n) { return rangeBuilder(n === 0 ? { end: 0 } : { start: -n }); },
    skip(n) { return skippedBuilder(n); },
    fetch(arg, options) { return client._fetchSeriesData(buildPath({}), arg, options); },
    fetchCsv(options) { return client.getText(buildPath({}, 'csv'), options); },
    len() { return client.getSeriesLen(name, index); },
    version() { return client.getSeriesVersion(name, index); },
    then(resolve, reject) { return this.fetch().then(resolve, reject); },
    get path() { return path; },
  };

  return endpoint;
}

class BitviewClientBase {
  /**
   * @param {BitviewClientOptions|string} options
   */
  constructor(options) {
    const isString = typeof options === 'string';
    const rawUrl = isString ? options : options.baseUrl;
    this.baseUrl = rawUrl.endsWith('/') ? rawUrl.slice(0, -1) : rawUrl;
    const url = _parseBaseUrl(this.baseUrl);
    this.url = url.href.endsWith('/') ? url.href.slice(0, -1) : url.href;
    this.domain = url.hostname;
    this.timeout = isString ? 30_000 : (options.timeout ?? 30_000);
    /** @type {Promise<Cache | null>} */
    this._browserCachePromise = _openBrowserCache(isString ? undefined : options.browserCache);
    /** @type {Cache | null} */
    this._browserCache = null;
    this._browserCachePromise.then(c => this._browserCache = c);
    const memOpt = isString ? undefined : options.memCache;
    this._memCacheMax = memOpt === false || memOpt === 0
      ? 0
      : (typeof memOpt === 'number' ? memOpt : _DEFAULT_MEM_CACHE_SIZE);
    /** @type {Map<string, _MemEntry<unknown>>} */
    this._memCache = new Map();
    /** The server requests go to, if not the configured URL. @type {string | null} */
    this._pinned = null;
    /** Servers passed over, until when. @type {Map<string, number>} */
    this._refused = new Map();
  }

  /**
   * Fetch `path` from the pinned server, else the configured URL. When several servers answer
   * one URL, each names itself in `bitview-origin` on what no cache keeps and the requests after
   * go to it, so what one server minted (a diff's `since`) stays with it. A success a cache
   * keeps, or whatever a named answer says, 5xx included, is the server's own and goes to the
   * caller; a server that fails to answer (network, timeout) or answers anything else without
   * the header is gone: it is passed over and a GET goes through the configured URL again. A
   * POST is never sent twice.
   * @param {string} path
   * @param {RequestInit} init
   * @param {AbortSignal} [signal]
   * @returns {Promise<Response>}
   */
  async _fetch(path, init, signal) {
    const pinned = this._pinned;
    if (pinned) {
      /** @type {Response | undefined} */
      let res;
      let failure;
      try {
        res = await fetch(`${pinned}${path}`, { ...init, signal: this._signal(signal) });
      } catch (e) {
        if (signal?.aborted) throw e;
        failure = e;
      }
      const own = !!res && (res.headers.has('bitview-origin') || ((res.ok || res.status === 304) && _cacheKeeps(res.headers)));
      if (!own) {
        this._refused.set(pinned, Date.now() + _REFUSE_MS);
        if (this._pinned === pinned) this._pinned = null;
      }
      if (own || init.method === 'POST') {
        if (!res) throw failure;
        return this._follow(res);
      }
      await res?.body?.cancel();
    }
    return this._follow(await fetch(`${this.baseUrl}${path}`, { ...init, signal: this._signal(signal) }));
  }

  /**
   * Pin the server the answer names, unless it's the configured URL or refused.
   * @param {Response} res
   */
  _follow(res) {
    const origin = !_cacheKeeps(res.headers) && res.headers.get('bitview-origin')?.replace(/\/+$/, '');
    if (origin && /^https?:\/\//.test(origin)) {
      if (origin === this.url) this._pinned = null;
      else if (!((this._refused.get(origin) ?? 0) > Date.now())) this._pinned = origin;
    }
    return res;
  }

  /**
   * @template T
   * @param {string} key
   * @returns {_MemEntry<T> | undefined}
   */
  _memGet(key) {
    if (!this._memCacheMax) return undefined;
    const hit = this._memCache.get(key);
    if (!hit) return undefined;
    this._memCache.delete(key);
    this._memCache.set(key, hit);
    return /** @type {_MemEntry<T>} */ (hit);
  }

  /**
   * @param {string} key
   * @param {string | null} etag
   * @param {unknown} value
   */
  _memSet(key, etag, value) {
    if (!this._memCacheMax) return;
    if (this._memCache.has(key)) this._memCache.delete(key);
    else if (this._memCache.size >= this._memCacheMax) {
      const oldest = this._memCache.keys().next().value;
      if (oldest !== undefined) this._memCache.delete(oldest);
    }
    this._memCache.set(key, { etag, value: _deepFreeze(value) });
  }

  /**
   * The request's timeout, joined with the caller's signal when one is given.
   * @param {AbortSignal} [signal]
   * @returns {AbortSignal}
   */
  _signal(signal) {
    const timeout = AbortSignal.timeout(this.timeout);
    const joined = signal ? AbortSignal.any([timeout, signal]) : timeout;
    // https://bugs.webkit.org/show_bug.cgi?id=329251: remove once Safari ships 325360@main.
    joined.addEventListener('abort', () => {});
    return joined;
  }

  /**
   * A failure from 502 up, or no answer, is asked again: after 1 s, doubling and jittered so pages that met one outage
   * come back apart, never sooner than the server's `Retry-After` (in seconds), at once when the device comes back
   * online, while the next try starts within 60 s of the call.
   * Then the last failure is thrown.
   * @param {string} path
   * @param {{ signal?: AbortSignal, cache?: boolean, etag?: string | null }} [options]
   * @returns {Promise<Response>}
   */
  async get(path, { signal, cache = true, etag } = {}) {
    /** @type {RequestInit} */
    const init = {};
    // Let browsers manage HTTP revalidation; explicit validators bypass their HTTP cache.
    const revalidate = cache && etag && typeof location === 'undefined';
    if (revalidate) init.headers = { 'If-None-Match': etag };
    if (!cache) init.cache = 'no-store';
    const last = performance.now() + _RETRY_WITHIN_MS;
    for (let wait = _RETRY_FIRST_MS; ; wait *= 2) {
      /** @type {Response | undefined} */
      let res;
      let failure;
      try {
        res = await this._fetch(path, init, signal);
      } catch (e) {
        if (signal?.aborted) throw e;
        failure = e;
      }
      if (res && res.status < 502) {
        if (!res.ok && !(revalidate && res.status === 304)) throw await _responseError(res);
        return res;
      }
      // Retry-After in delta-seconds only: our server sends no HTTP-date.
      const retryAfter = res?.headers.get('Retry-After') ?? '';
      const delay = Math.max(/^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : 0, wait * (0.5 + Math.random() / 2));
      if (performance.now() + delay > last) throw res ? await _responseError(res) : failure;
      await res?.body?.cancel();
      await _sleep(delay, signal);
    }
  }

  /**
   * Make a GET request with layered caching.
   *
   * Contract:
   * - The returned Promise resolves with the **freshest** value (post-revalidation) and rejects
   *   when that fails, even if a stale value was already delivered.
   * - `onValue` fires once with the freshest value, or twice if a stale snapshot
   *   could be shown first (stale-while-revalidate). On a 304 there is no second fire.
   * - Responses marked `Cache-Control: no-store` are never cached.
   *
   * Layers:
   * - L1 (memCache): parsed values keyed by body kind, JSON key-preservation schema and URL. Lets 304s
   *   skip the parse entirely. A value it holds is shared by every caller, so it's frozen deeply.
   * - L2 (browserCache): Cache API, survives reload and feeds onValue fast on cold start.
   *
   * @template T
   * @param {string} path
   * @param {'json' | 'json?' | 'text' | 'bytes'} kind - The body reader, part of the memCache key
   * @param {(res: Response) => Promise<T>} parse - Response body reader
   * @param {ClientFetchOptions<T>} [options]
   * @param {*} [schema] - JSON key-preservation schema used by the body reader
   * @returns {Promise<T>}
   */
  async _getCached(path, kind, parse, { onValue, signal, cache = true, memCache = true } = {}, schema) {
    if (!cache) {
      const res = await this.get(path, { signal, cache });
      const value = await parse(res);
      if (onValue) onValue(value);
      return value;
    }

    const url = `${this.baseUrl}${path}`;
    const key = `${kind} ${JSON.stringify(schema) ?? ''} ${url}`;
    const useMemCache = memCache !== false;
    /** @type {_MemEntry<T> | undefined} */
    const memHit = useMemCache ? this._memGet(key) : undefined;
    const browserCache = this._browserCache;
    /** @param {Response} res */
    const storable = (res) => !/no-store/i.test(res.headers.get('Cache-Control') ?? '');
    /** Parse a fresh response, cache it unless `no-store`, and deliver it. @param {Response} res */
    const fresh = async (res) => {
      const keep = storable(res);
      const cloned = keep && browserCache ? res.clone() : null;
      const value = await parse(res);
      if (keep && useMemCache) this._memSet(key, res.headers.get('ETag'), value);
      if (cloned && browserCache) {
        const cacheStore = browserCache;
        _runIdle(() => cacheStore.put(url, cloned));
      }
      if (onValue) onValue(value);
      return value;
    };

    // L1 fast path: deliver from memCache, revalidate via network.
    // ETag match → zero parse, zero clone, zero cache write, no second onValue fire.
    if (memHit) {
      if (onValue) onValue(memHit.value);
      const res = await this.get(path, { signal, etag: memHit.etag });
      const netEtag = res.headers.get('ETag');
      const keep = storable(res);
      if (res.status === 304 || (keep && netEtag && netEtag === memHit.etag)) {
        await res.body?.cancel();
        return memHit.value;
      }
      // Now `no-store`: the URL's cached value goes, and this answer is the caller's own.
      if (!keep) this._memCache.delete(key);
      return fresh(res);
    }

    // L1 miss: race browserCache (stale snapshot) vs network (fresh).
    let networkSettled = false;
    // What this request's stale snapshot delivered, if anything.
    let shown = /** @type {{ value: T } | null} */ (null);
    const stale = onValue && browserCache
      ? browserCache.match(url).then(async (res) => {
          if (!res || networkSettled || signal?.aborted) return;
          // Older clients stored `no-store` responses: drop them.
          if (!storable(res)) return void browserCache.delete(url);
          const value = await parse(res);
          if (networkSettled || signal?.aborted) return;
          if (useMemCache) this._memSet(key, res.headers.get('ETag'), value);
          shown = { value };
          onValue(value);
        }).catch(() => {})
      : null;

    let res;
    try {
      res = await this.get(path, { signal });
    } catch (e) {
      // The stale snapshot, if any, arrives before the rejection, never after.
      await stale;
      throw e;
    }
    networkSettled = true;
    const netEtag = res.headers.get('ETag');
    // memCache already holds this ETag (our stale snapshot or a concurrent request) → reuse, skip
    // the parse; deliver it unless this request already showed that very value. A `no-store`
    // answer drops the URL's cached value instead and is the caller's own.
    const keep = storable(res);
    if (!keep && useMemCache) this._memCache.delete(key);
    const populated = keep && useMemCache ? /** @type {_MemEntry<T> | undefined} */ (this._memGet(key)) : undefined;
    if (populated && netEtag && netEtag === populated.etag) {
      await res.body?.cancel();
      if (onValue && shown?.value !== populated.value) onValue(populated.value);
      return populated.value;
    }
    return fresh(res);
  }

  /**
   * Cached and supports `onValue`. Field names come camelCased, map keys as sent (`keep`). The
   * value may be the memory cache's, shared and frozen: typed so, as `Frozen<T>` for the `T` given
   * (`getJson<T>(…)`, or a cast in JavaScript: `unknown` otherwise).
   * @template [T=unknown]
   * @param {string} path
   * @param {ClientFetchOptions<Frozen<T>>} [options]
   * @param {*} [keep] Where the response has maps, as `_camelKeys` takes it
   * @returns {Promise<Frozen<T>>}
   */
  getJson(path, options, keep) {
    return this._getCached(path, 'json', _readJson(keep), options, keep);
  }

  /**
   * `getJson` reading a 204 (no content) as `null`.
   * @template [T=unknown]
   * @param {string} path
   * @param {ClientFetchOptions<Frozen<T> | null>} [options]
   * @param {*} [keep] Where the response has maps, as `_camelKeys` takes it
   * @returns {Promise<Frozen<T> | null>}
   */
  getJsonOrNull(path, options, keep) {
    return this._getCached(path, 'json?', _readJson(keep, true), options, keep);
  }

  /**
   * `getJson` for series answers, typed by the caller as the series they are (their data already frozen).
   * @param {string} path
   * @param {ClientFetchOptions<any>} [options]
   * @returns {Promise<any>}
   */
  _getSeriesJson(path, options) {
    return this.getJson(path, options, _SERIES_KEEP);
  }

  /**
   * Cached and supports `onValue`, same as `getJson`.
   * @param {string} path
   * @param {ClientFetchOptions<string>} [options]
   * @returns {Promise<string>}
   */
  getText(path, options) {
    return this._getCached(path, 'text', (res) => res.text(), options);
  }

  /**
   * Cached and supports `onValue`, same as `getJson`.
   * @param {string} path
   * @param {ClientFetchOptions<Uint8Array>} [options]
   * @returns {Promise<Uint8Array>}
   */
  getBytes(path, options) {
    return this._getCached(path, 'bytes', async (res) => new Uint8Array(await res.arrayBuffer()), options);
  }

  /**
   * POST responses are uncached and never invoke `onValue` — every call hits
   * the network with the same body and returns the upstream response.
   *
   * @param {string} path
   * @param {string} body
   * @param {{ signal?: AbortSignal, contentType?: string }} [options]
   * @returns {Promise<Response>}
   */
  async post(path, body, { signal, contentType } = {}) {
    const headers = contentType ? { 'Content-Type': contentType } : undefined;
    const res = await this._fetch(path, { method: 'POST', body, headers }, signal);
    if (!res.ok) throw await _responseError(res);
    return res;
  }

  /**
   * @template T
   * @param {string} path
   * @param {string} body
   * @param {{ signal?: AbortSignal, contentType?: string }} [options]
   * @param {*} [keep] Where the response has maps, as `_camelKeys` takes it
   * @returns {Promise<T>}
   */
  async postJson(path, body, options, keep) {
    return _readJson(keep)(await this.post(path, body, options));
  }

  /**
   * @param {string} path
   * @param {string} body
   * @param {{ signal?: AbortSignal, contentType?: string }} [options]
   * @returns {Promise<string>}
   */
  async postText(path, body, options) {
    const res = await this.post(path, body, options);
    return res.text();
  }

  /**
   * @param {string} path
   * @param {string} body
   * @param {{ signal?: AbortSignal, contentType?: string }} [options]
   * @returns {Promise<Uint8Array>}
   */
  async postBytes(path, body, options) {
    const res = await this.post(path, body, options);
    return new Uint8Array(await res.arrayBuffer());
  }

  /**
   * @template T
   * @param {string} path
   * @param {DateSeriesFetchArg<T>} [arg]
   * @param {ClientFetchOptions<DateSeriesData<T>>} [options]
   * @returns {Promise<DateSeriesData<T>>}
   */
  async _fetchSeriesData(path, arg, options) {
    const requestOptions = typeof arg === 'function'
      ? { ...(options ?? {}), onValue: arg }
      : { ...(arg ?? {}), ...(options ?? {}) };
    const onValue = requestOptions.onValue;
    const wrappedOnValue = onValue ? (/** @type {SeriesData<T>} */ raw) => onValue(_wrapSeriesData(raw)) : undefined;
    const raw = await this._getSeriesJson(path, { ...requestOptions, onValue: wrappedOnValue });
    return _wrapSeriesData(raw);
  }
}

/**
 * Materialize and replace a lazy object property.
 * @template T
 * @param {object} owner
 * @param {string} name
 * @param {() => T} init
 * @returns {T}
 */
function _lazy(owner, name, init) {
  const value = init();
  Object.defineProperty(owner, name, { value, writable: true, enumerable: true, configurable: true });
  return value;
}

const _MASK_64 = 0xffffffffffffffffn;
// RapidHash v3's secrets 1 and 2: the only ones payloads of at most 65 bytes reach.
const _RAPIDHASH_SECRET_1 = 0x8bb84b93962eacc9n;
const _RAPIDHASH_SECRET_2 = 0x4b33a62ed433d4a3n;
const _RAPIDHASH_SEED = _rapidHashSeed(0n);

/** @param {bigint} value */
function _u64(value) {
  return value & _MASK_64;
}

/** @param {bigint} left @param {bigint} right */
function _rapidMix(left, right) {
  const result = _u64(left) * _u64(right);
  return _u64(result) ^ _u64(result >> 64n);
}

/** @param {bigint} left @param {bigint} right @returns {[bigint, bigint]} */
function _rapidMum(left, right) {
  const result = _u64(left) * _u64(right);
  return [_u64(result), _u64(result >> 64n)];
}

/** @param {bigint} seed */
function _rapidHashSeed(seed) {
  return _u64(seed ^ _rapidMix(seed ^ _RAPIDHASH_SECRET_2, _RAPIDHASH_SECRET_1));
}

/** @param {Uint8Array} bytes @param {number} offset */
function _readU32(bytes, offset) {
  return (
    BigInt(bytes[offset]) |
    (BigInt(bytes[offset + 1]) << 8n) |
    (BigInt(bytes[offset + 2]) << 16n) |
    (BigInt(bytes[offset + 3]) << 24n)
  );
}

/** @param {Uint8Array} bytes @param {number} offset */
function _readU64(bytes, offset) {
  return _readU32(bytes, offset) | (_readU32(bytes, offset + 4) << 32n);
}

/** @param {Uint8Array | ArrayBuffer | ArrayBufferView | number[]} payload */
function _asUint8Array(payload) {
  if (payload instanceof Uint8Array) return payload;
  if (payload instanceof ArrayBuffer) return new Uint8Array(payload);
  if (ArrayBuffer.isView(payload)) return new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength);
  if (Array.isArray(payload)) return new Uint8Array(payload);
  throw new Error("Expected address payload bytes");
}

/** @param {Uint8Array | ArrayBuffer | ArrayBufferView | number[]} payload */
function _rapidHashV3(payload) {
  const bytes = _asUint8Array(payload);
  const length = bytes.length;
  if (length === 0) throw new Error("Expected a non-empty address payload");
  if (length > 65) throw new Error("Expected at most 65 address payload bytes");

  let seed = _RAPIDHASH_SEED;
  let a = 0n;
  let b = 0n;
  let remainder;

  if (length <= 16) {
    if (length >= 4) {
      seed ^= BigInt(length);
      if (length >= 8) {
        a ^= _readU64(bytes, 0);
        b ^= _readU64(bytes, length - 8);
      } else {
        a ^= _readU32(bytes, 0);
        b ^= _readU32(bytes, length - 4);
      }
    } else {
      a ^= (BigInt(bytes[0]) << 45n) | BigInt(bytes[length - 1]);
      b ^= BigInt(bytes[length >> 1]);
    }
    remainder = BigInt(length);
  } else {
    seed = _rapidMix(_readU64(bytes, 0) ^ _RAPIDHASH_SECRET_2, _readU64(bytes, 8) ^ seed);
    if (length > 32) {
      seed = _rapidMix(_readU64(bytes, 16) ^ _RAPIDHASH_SECRET_2, _readU64(bytes, 24) ^ seed);
      if (length > 48) {
        seed = _rapidMix(_readU64(bytes, 32) ^ _RAPIDHASH_SECRET_1, _readU64(bytes, 40) ^ seed);
        if (length > 64) {
          seed = _rapidMix(_readU64(bytes, 48) ^ _RAPIDHASH_SECRET_1, _readU64(bytes, 56) ^ seed);
        }
      }
    }
    remainder = BigInt(length);
    a ^= _readU64(bytes, length - 16) ^ remainder;
    b ^= _readU64(bytes, length - 8);
  }

  a ^= _RAPIDHASH_SECRET_1;
  b ^= seed;
  [a, b] = _rapidMum(a, b);
  return _rapidMix(a ^ 0xaaaaaaaaaaaaaaaan, b ^ _RAPIDHASH_SECRET_1 ^ remainder);
}

/** @param {number} nibbles */
function _validateHashPrefixNibbles(nibbles) {
  if (!Number.isInteger(nibbles) || nibbles < 1 || nibbles > 16) {
    throw new Error("Expected hash-prefix length from 1 to 16 hex nibbles");
  }
}

/**
 * @param {AddressOutputType} addressType
 * @param {Uint8Array | ArrayBuffer | ArrayBufferView | number[]} payload
 */
function _validateAddressPayloadForType(addressType, payload) {
  const length = _asUint8Array(payload).length;
  const expected = _ADDRESS_PAYLOAD_LENGTHS.get(addressType);
  if (expected === undefined) {
    throw new Error(`Unsupported address type for address payload hash-prefix: ${addressType}`);
  }
  if (length !== expected) {
    throw new Error(`Expected ${addressType} address payload length ${expected} bytes`);
  }
}

/**
 * Compute the RapidHash v3 hash-prefix used by `/api/address/hash-prefix/{address_type}/{prefix}`.
 * @param {Uint8Array | ArrayBuffer | ArrayBufferView | number[]} payload
 * @param {number} nibbles - Prefix length from 1 to 16 hex nibbles
 * @returns {string}
 */
function addressPayloadHashPrefix(payload, nibbles) {
  _validateHashPrefixNibbles(nibbles);
  return _rapidHashV3(payload).toString(16).padStart(16, "0").slice(0, nibbles);
}

export { BitviewClientBase, BitviewError, _endpoint, _lazy, _validateAddressPayloadForType, _wrapSeriesData, addressPayloadHashPrefix, dateToIndex, indexToDate };
