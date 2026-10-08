import { useRef, useState } from "react";
import { Experience, type ExperienceHandle } from "./components/Experience";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { LoadingOverlay } from "./components/LoadingOverlay";
import { SceneError } from "./components/SceneError";
import { ThemeToggle } from "./components/ThemeToggle";
import { usePrefersReducedMotion } from "./hooks/usePrefersReducedMotion";
import { useTheme } from "./hooks/useTheme";

const REPO_URL = "https://github.com/leereilly/h4x0r3d-badge";

const SPECS: Array<[string, string]> = [
  ["Microcontroller", "RP2350"],
  ["Display", "Programmable panel"],
  ["Input", "5 tactile buttons"],
  ["Connectivity", "USB-C"],
  ["Form", "PCB badge · lanyard"],
];

export default function App() {
  const reducedMotion = usePrefersReducedMotion();
  const { theme, toggle } = useTheme();
  const experience = useRef<ExperienceHandle>(null);
  const [audioStatus, setAudioStatus] = useState("");

  return (
    <div className="app">
      <nav className="nav" aria-label="Primary">
        <a className="wordmark" href={REPO_URL} aria-label="H4X0R3D BADGE home">
          H4X0R3D BADGE
        </a>
        <div className="nav__links">
          <a href="#about">About</a>
          <a href="#hardware">Hardware</a>
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            GitHub
          </a>
          <ThemeToggle theme={theme} onToggle={toggle} />
        </div>
      </nav>

      <main className="layout">
        <section className="panel" id="about">
          <p className="eyebrow">Hackable Badge / 001</p>
          <h1 className="product">H4X0R3D BADGE</h1>
          <p className="lede">A programmable badge. Yours to hack.</p>

          <dl className="specs" id="hardware">
            {SPECS.map(([term, value]) => (
              <div className="specs__row" key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>

          <a className="source-link" href={REPO_URL} target="_blank" rel="noreferrer">
            View source
            <span aria-hidden="true" className="source-link__arrow">
              ↗
            </span>
          </a>
        </section>

        <section className="stage" aria-label="Interactive 3D badge viewer">
          <ErrorBoundary fallback={(reset) => <SceneError onRetry={reset} />}>
            <Experience ref={experience} reducedMotion={reducedMotion} theme={theme} onAudioStatus={setAudioStatus} />
          </ErrorBoundary>

          <LoadingOverlay />

          <div className="controls">
            <span className="controls__hint" role="status">
              {audioStatus || "CLICK TO PLAY · DRAG TO ROTATE · DOUBLE-CLICK TO RESET"}
            </span>
            <button
              type="button"
              className="controls__reset"
              onClick={() => experience.current?.resetView()}
              aria-label="Reset the camera view"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path
                  d="M12 5V2L7 7l5 5V8a6 6 0 1 1-6 6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              RESET
            </button>
          </div>

          <p className="sr-only">
            Use a pointer or touch to rotate the 3D badge. Scroll or pinch to zoom. Use the
            reset button to return the camera to its starting position.
            Click the badge for DOOM keyboard focus and sound. Escape opens the original menu.
            W/S or up/down move, A/D strafe, left/right turn, Shift runs, Space or Control fires,
            E opens doors, 1–7 select owned weapons, and Tab opens the automap.
            Tab is captured while playing; click outside the viewer to return to the page.
          </p>
        </section>
      </main>

      <footer className="footer">
        <span>H4X0R3D BADGE · Interactive hardware showcase</span>
        <a href={REPO_URL} target="_blank" rel="noreferrer">
          github.com/leereilly/h4x0r3d-badge
        </a>
      </footer>
    </div>
  );
}
