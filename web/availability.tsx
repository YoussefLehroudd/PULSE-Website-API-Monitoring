import type { Bucket } from "../shared/schema";
export function periods(data: Bucket[], days: number) {
  const length = days === 1 ? 24 : days;
  const size = days === 1 ? 3600 : 86400;
  const current = Math.floor(Date.now() / 1000 / size) * size;
  const indexed = new Map(data.map((b) => [b.at, b]));
  return Array.from({ length }, (_, i) => {
    const at = current - (length - i - 1) * size;
    const b = indexed.get(at);
    return {
      at,
      label: new Date(at * 1000).toLocaleString(
        undefined,
        days === 1 ? { hour: "2-digit" } : { month: "short", day: "numeric" },
      ),
      ms: b?.measured ? Math.round(b.latency / b.measured) : null,
      passed: b?.passed ?? 0,
      total: b?.total ?? 0,
    };
  });
}
export function Availability({
  series,
}: {
  series: ReturnType<typeof periods>;
}) {
  return (
    <div className="availability">
      <small>Check availability</small>
      <div className="segments" role="group" aria-label="Availability by time period">
        {series.map((b) => {
          const pct = b.total ? (100 * b.passed) / b.total : null;
          const label =
            b.label +
            " · " +
            (pct === null
              ? "No checks"
              : pct.toFixed(1) + "% passed · " + b.total + " checks");
          return (
            <span
              key={b.at}
              role="img"
              title={label}
              aria-label={label}
              className={
                pct === null
                  ? ""
                  : pct === 100
                    ? "pass"
                    : pct === 0
                      ? "fail"
                      : "mixed"
              }
            />
          );
        })}
      </div>
      <small className="endpoints">
        <span>{series[0].label}</span>
        <span>{series.at(-1)?.label}</span>
      </small>
    </div>
  );
}
