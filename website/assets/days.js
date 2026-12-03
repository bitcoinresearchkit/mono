// @ts-check
// Which of a day1 series' days is over, for the pages that show the last one as now and count only completed days.

/**
 * Whether the last day a day1 series serves is over. It is open while its date is today's (UTC); once that is past it is
 * complete, though the server serves a new day only from that day's first block, and until then the one before stays the
 * last. A date ahead of the visitor's clock is open: a clock running behind never counts an open day.
 * @param {string} date the last served day's, `YYYY-MM-DD`
 */
export const completed = (date) => date < new Date().toISOString().slice(0, 10);
