// Live visitor count poller without any DOM: `read` and the timers come in,
// `onChange(countOrNull)` goes out.
export const LIVE_MS = 30000;

export function liveView(count) {
  if (count === null || count === undefined) return { hidden: true, text: "", pulse: false };
  return { hidden: false, text: count.toLocaleString("en-US"), pulse: count > 0 };
}

export function createLive({
  read,
  onChange,
  setTimer = globalThis.setTimeout,
  clearTimer = globalThis.clearTimeout,
  every = LIVE_MS,
}) {
  let site = null;
  let seq = 0;
  let timer = null;

  const clear = () => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  };

  function poll() {
    const mine = seq;
    const current = site;
    const next = () => {
      if (mine !== seq) return;
      timer = setTimer(() => {
        timer = null;
        poll();
      }, every);
    };
    let pending;
    try {
      pending = Promise.resolve(read(current));
    } catch (error) {
      pending = Promise.reject(error);
    }
    pending.then(
      (count) => {
        if (mine !== seq) return;
        onChange(count);
        next();
      },
      () => {
        if (mine !== seq) return;
        onChange(null);
        next();
      },
    );
  }

  function watch(next) {
    const wanted = next === undefined ? null : next;
    if (wanted === site) return;
    clear();
    seq += 1;
    site = wanted;
    onChange(null);
    if (site !== null) poll();
  }

  return { watch, stop: () => watch(null) };
}
