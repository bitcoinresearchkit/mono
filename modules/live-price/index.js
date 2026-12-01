// @ts-check
// The live price (chain and mempool, `GET /api/oracle/price`), watched: one way for every page that shows it.

/**
 * @typedef {object} Reading
 * @property {number | null} price dollars per bitcoin; null until the first answer
 * @property {number} changedAt when the price last changed (ms since the epoch), 0 before the first
 * @property {number} missedSince when asking began to fail (ms since the epoch), 0 while it answers
 */

/**
 * Asks `client.getLivePrice` every `every` ms while the page is visible, at once when it shows again, never two asks at
 * once. `told` hears every change of price or of reach. The next ask waits `every` after the last one ends, failed or
 * not: the one backoff is get()'s own, which asks a failing server again for up to a minute within the call (doubling,
 * jittered, after Retry-After, at once on coming back online), shared by every request a page makes; a second doubling
 * between asks would only stack on it. The browser's HTTP cache revalidates each ask (the server sends max-age=1 and an
 * ETag), so an unchanged price costs a 304.
 * @param {{ getLivePrice(options?: { signal?: AbortSignal, memCache?: boolean }): Promise<unknown> }} client
 * @param {number} every ms between asks: 1000 for a page about the price, longer where it's a detail
 * @param {(reading: Reading) => void} told
 * @returns {() => void} stops watching
 */
export function watchLivePrice(client, every, told) {
  /** @type {Reading} */
  const reading = { price: null, changedAt: 0, missedSince: 0 };
  const stopped = new AbortController();
  let timer = 0, asking = false;
  const ask = async () => {
    if (asking || stopped.signal.aborted || document.hidden) return;
    clearTimeout(timer);
    asking = true;
    try {
      const price = await client.getLivePrice({ signal: stopped.signal, memCache: false });
      if (typeof price !== "number" || !Number.isFinite(price)) throw new Error(`live price: not a number (${price})`);
      if (price !== reading.price || reading.missedSince) {
        if (price !== reading.price) [reading.price, reading.changedAt] = [price, Date.now()];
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
