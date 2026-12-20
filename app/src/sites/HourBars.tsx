export function HourBars({ values, hour }: { values: number[]; hour: number | null }) {
  const width = 480;
  const height = 44;
  const slot = width / 24;
  const barWidth = Math.min(10, slot - 3);
  const max = Math.max(1, ...values);

  return (
    <svg
      class={hour === null ? undefined : "has-hour"}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {values.some((value) => value > 0) && (
        <line x1="0" x2={width} y1={height - 0.5} y2={height - 0.5} vector-effect="non-scaling-stroke" />
      )}
      {values.map((value, i) => {
        const barHeight = value === 0 ? 0 : Math.max(1.5, (value / max) * (height - 4));
        return (
          <rect
            key={i}
            x={slot * i + (slot - barWidth) / 2}
            y={height - barHeight}
            width={barWidth}
            height={barHeight}
            rx="1.5"
            class={i === hour ? "on" : undefined}
          />
        );
      })}
    </svg>
  );
}
