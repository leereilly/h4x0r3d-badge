import { useProgress } from "@react-three/drei";

/**
 * Cinematic loading overlay driven by drei's global load progress store.
 * Fades out once assets are ready.
 */
export function LoadingOverlay() {
  const { active, progress, item } = useProgress();
  const pct = Math.min(100, Math.round(progress));

  return (
    <div
      className={`loading-overlay ${active ? "is-active" : "is-done"}`}
      role="status"
      aria-live="polite"
      aria-hidden={!active}
    >
      <div className="loading-card">
        <p className="loading-title">Loading badge</p>
        <div className="loading-bar" aria-hidden="true">
          <span className="loading-bar__fill" style={{ width: `${pct}%` }} />
        </div>
        <p className="loading-meta">
          {pct}% {item ? `· ${shorten(item)}` : ""}
        </p>
      </div>
    </div>
  );
}

function shorten(url: string): string {
  try {
    const name = url.split("/").pop() ?? url;
    return name.length > 28 ? `${name.slice(0, 25)}…` : name;
  } catch {
    return "asset";
  }
}
