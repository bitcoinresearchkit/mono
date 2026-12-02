// @ts-check
// The live price (chain and mempool, `GET /api/oracle/price`), watched: one way for every page that shows it.

/**
 * @typedef {object} Reading
 * @property {number | null} price dollars per bitcoin; null until the first answer
 * @property {number} readAt when the price was last read (ms since the epoch), 0 before the first
 * @property {number} missedSince when asking began to fail (ms since the epoch), 0 while it answers
 */

/**
 * Asks `client.getLivePrice` every `every` ms while the page is visible, at once when it shows again, never two asks at
 * once. `told` hears every change of price or of reach. The next ask waits `every` after the last one ends, failed or
 * not. An ask is given 10 s, within which get() asks a failing server again (doubling, jittered, after Retry-After), so a
 * page shows the price missed within seconds rather than after get()'s minute of retries, or never while get() hangs
 * when every server fails. The browser's HTTP cache revalidates each ask (the server sends max-age=1 and an ETag), so an
 * unchanged price costs a 304.
 * @param {{ getLivePrice(options?: { signal?: AbortSignal, memCache?: boolean }): Promise<unknown> }} client
 * @param {number} every ms between asks: 1000 for a page about the price, longer where it's a detail
 * @param {(reading: Reading) => void} told
 * @returns {() => void} stops watching
 */
export function watchLivePrice(client, every, told) {
  /** @type {Reading} */
  const reading = { price: null, readAt: 0, missedSince: 0 };
  const stopped = new AbortController();
  let timer = 0, asking = false;
  const ask = async () => {
    if (asking || stopped.signal.aborted || document.hidden) return;
    clearTimeout(timer);
    asking = true;
    try {
      // (An ask that hangs counts as missed and is asked again: a stalled connection never answers or fails by itself.)
      const price = await client.getLivePrice({ signal: AbortSignal.any([stopped.signal, AbortSignal.timeout(10_000)]), memCache: false });
      if (typeof price !== "number" || !Number.isFinite(price)) throw new Error(`live price: not a number (${price})`);
      reading.readAt = Date.now();
      if (price !== reading.price || reading.missedSince) {
        reading.price = price;
        reading.missedSince = 0;
        told({ ...reading });
      }
    } catch (error) {
      if (stopped.signal.aborted) return;
      if (!reading.missedSince) {
        reading.missedSince = Date.now();
        told({ ...reading });
      }
      console.warn(error);
    } finally {
      asking = false;
      if (!stopped.signal.aborted && !document.hidden) timer = setTimeout(ask, every);
    }
  };
  document.addEventListener("visibilitychange", ask, { signal: stopped.signal });
  ask();
  return () => {
    stopped.abort();
    clearTimeout(timer);
  };
}
