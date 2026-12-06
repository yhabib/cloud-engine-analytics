const WIDTH = 240;
const HEIGHT = 48;
const INSET = 2;

const round = (n: number) => Math.round(n * 100) / 100;

function clean(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const list = (Array.isArray(values) ? values : []).map(clean);
  const max = Math.max(0, ...list);
  const bottom = HEIGHT - INSET;
  const y = (v: number) => (max === 0 ? bottom : round(bottom - (v / max) * (bottom - INSET)));

  let points: [number, number][];
  if (list.length <= 1) {
    const py = y(list[0] ?? 0);
    points = [
      [0, py],
      [WIDTH, py],
    ];
  } else {
    points = list.map((v, i) => [round((i * WIDTH) / (list.length - 1)), y(v)]);
  }

  const line = points.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px} ${py}`).join(" ");
  const last = points[points.length - 1][0];
  const area = `${line} L${last} ${HEIGHT} L${points[0][0]} ${HEIGHT} Z`;
  const decorative = label.trim() === "";

  return (
    <svg
      class="sparkline"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? "true" : undefined}
      focusable="false"
    >
      {!decorative && <title>{label}</title>}
      <path class="sparkline__area" d={area} />
      <path class="sparkline__line" d={line} />
    </svg>
  );
}
