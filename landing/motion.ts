const WORD_STEP_MS = 70;
const DOT_EXTRA_MS = 200;

export interface MotionDeps {
  root: Pick<Document, "documentElement" | "querySelectorAll">;
  matchMedia: (query: string) => Pick<MediaQueryList, "matches">;
  navigator: Pick<Navigator, "webdriver">;
  IntersectionObserver?: typeof IntersectionObserver;
}

export function init(deps: MotionDeps) {
  const { root } = deps;
  if (deps.matchMedia("(prefers-reduced-motion: reduce)").matches || deps.navigator.webdriver === true) return;
  root.documentElement.classList.add("js-motion");

  const words = root.querySelectorAll<HTMLElement>(".land-hero .land-h1 .land-w");
  words.forEach((word, i) => {
    word.style.setProperty("animation-delay", `${i * WORD_STEP_MS}ms`);
  });
  root.querySelectorAll<HTMLElement>(".land-hero .land-h1 .land-dot").forEach((dot) => {
    dot.style.setProperty("animation-delay", `${words.length * WORD_STEP_MS + DOT_EXTRA_MS}ms`);
  });

  const reveals = root.querySelectorAll<HTMLElement>(".land-rv");
  const Observer = deps.IntersectionObserver;
  if (!Observer) {
    for (const el of reveals) el.classList.add("land-in");
    return;
  }
  const observer = new Observer((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("land-in");
      observer.unobserve(entry.target);
    }
  });
  for (const el of reveals) observer.observe(el);
}

if (typeof document !== "undefined") {
  init({
    root: document,
    matchMedia: (q) => window.matchMedia(q),
    navigator,
    IntersectionObserver: typeof IntersectionObserver === "undefined" ? undefined : IntersectionObserver,
  });
}
