# bitview-motion

Motion for the browser as functions of elapsed time, never of frames: springs, flick glides, a velocity tracker, a
frame clock that stays steady when the browser rounds its timers, and `prefers-reduced-motion` read once. No
dependencies, no build, typed by JSDoc. It is what [bitview-charts](https://www.npmjs.com/package/bitview-charts) pans
and flicks with, and what the pages of [bitview.space](https://bitview.space) move with.

[npm](https://www.npmjs.com/package/bitview-motion) | [Source](https://github.com/bitcoinresearchkit/mono/tree/main/modules/bitview-motion)

```sh
npm install bitview-motion
```

```js
import { spring, glide, thrown, rubber, velocityTracker, motionTime, reduced, whenReduced } from "bitview-motion";
import { spring } from "bitview-motion/physics.js";            // or one module
import { spring } from "/modules/bitview-motion/physics.js";   // on bitview.space, beside the pages
```

- `spring({ from, to, velocity?, duration?, bounce?, rest? })`: Apple's spring (WWDC23 10158), `bounce` from -1 to 1
  (0, critically damped). Returns `{ at(t), velocity(t), done(t) }`, `t` in ms since it began.
- `glide({ from, velocity, rate, least? })`: a let-go glide slowing at `rate` (-ln of the speed kept a millisecond).
  Returns `{ to, duration, at(t), velocity(t), done(t) }`.
- `FLICK_RATE`, `FLICK_LEAST`: a finger's flick slows at `FLICK_RATE`; one let go slower than `FLICK_LEAST` px a
  millisecond was placing, not flicking.
- `thrown({ velocity, rate, least? })`: a glide let go, read each frame by `step(now)` as how far it went on
  since the last read, its first a frame's worth: for a value other things move too. `velocity`, its speed at that read.
- `rubber(past, size)`: how far a pull past an end shows, less and less, up to `size` (iOS's rubber band); `RUBBER`, its
  give as it starts.
- `velocityTracker(span?)`: `add(t, x)` samples, `velocity(now)` their least-squares slope (iOS input timestamps are
  noisy; the last two samples would not do), `reset()`.
- `motionClock()` and `motionTime()`: frame times that stay steady when the browser rounds them (fingerprinting
  resistance would stand a motion still a frame and leap the next); `motionTime()` counts from its first frame.
- `reduced()` and `whenReduced(listener)`: `prefers-reduced-motion`, read once from the change events; `glide`
  resolves at once under it (a `spring` runs: iOS settles a rubber band under it too). Never true in a worker (no media queries).
