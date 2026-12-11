/**
 * A global identifier call such as requestAnimationFrame(fn) has an undefined
 * receiver, while window.requestAnimationFrame(fn) has the Window receiver.
 */
export function isWindowCallReceiver(thisArg: unknown, win: Window): boolean {
  return thisArg === undefined || thisArg === win;
}

/**
 * Schedules Window.requestAnimationFrame callbacks at a configured cadence.
 * Native RAF remains the clock source so callbacks stay synchronized with
 * rendering; the callback timestamp advances by the configured interval so
 * timestamp-based refresh-rate probes do not observe native frame quantization.
 */
export function createRefreshRateScheduler(win: Window, refreshRate: number) {
  const interval = 1000 / refreshRate;
  const requestNativeFrame = win.requestAnimationFrame.bind(win);
  const cancelNativeFrame = win.cancelAnimationFrame.bind(win);
  const callbacks = new Map<number, FrameRequestCallback>();

  let nextId = 0;
  let nativeFrameId: number | null = null;
  let nextFrameTime: number | null = null;
  let virtualTimestamp: number | null = null;
  let dispatching = false;

  const resetClock = () => {
    nextFrameTime = null;
    virtualTimestamp = null;
  };

  const scheduleFrame = () => {
    if (dispatching || nativeFrameId != null || callbacks.size === 0) return;

    nativeFrameId = requestNativeFrame((timestamp) => {
      nativeFrameId = null;

      // Wait for the next eligible native frame. The tolerance avoids an
      // unnecessary extra display frame from floating-point rounding.
      if (nextFrameTime != null && timestamp < nextFrameTime - 1) {
        scheduleFrame();
        return;
      }

      if (nextFrameTime == null || virtualTimestamp == null) {
        virtualTimestamp = timestamp;
        nextFrameTime = timestamp + interval;
      } else {
        // Advance the native deadline by whole target intervals. If native RAF
        // is slower, skip missed deadlines rather than dispatching a burst.
        const missed = Math.max(1, Math.floor((timestamp - nextFrameTime) / interval) + 1);
        nextFrameTime += missed * interval;

        // Advance once per delivered callback, not once per missed deadline.
        // This is the value exposed to sites measuring RAF timestamp deltas.
        virtualTimestamp += interval;
      }

      const frameTimestamp = virtualTimestamp;
      dispatching = true;
      try {
        // A callback requested while this batch is running belongs to the next
        // frame, just as it does with the native requestAnimationFrame API.
        const batch = Array.from(callbacks.entries());
        for (const [id, callback] of batch) {
          if (!callbacks.has(id)) continue;
          callbacks.delete(id);
          try {
            callback.call(win, frameTimestamp);
          } catch (error) {
            win.setTimeout(() => { throw error; }, 0);
          }
        }
      } finally {
        dispatching = false;
        if (callbacks.size === 0) resetClock();
        scheduleFrame();
      }
    });
  };

  const requestAnimationFrame = (callback: FrameRequestCallback): number => {
    // Match the unsigned-long identifier used by browsers and avoid reusing an
    // identifier that is still present in the pending callback map.
    do {
      nextId = (nextId + 1) >>> 0;
    } while (callbacks.has(nextId));

    callbacks.set(nextId, callback);
    scheduleFrame();
    return nextId;
  };

  const cancelAnimationFrame = (id: number): void => {
    callbacks.delete(Number(id) >>> 0);

    if (callbacks.size === 0) {
      if (nativeFrameId != null) cancelNativeFrame(nativeFrameId);
      nativeFrameId = null;
      resetClock();
    }
  };

  return { requestAnimationFrame, cancelAnimationFrame };
}
