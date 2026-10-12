import { useCallback, useRef, useState } from "react";
import { Experience, type ExperienceHandle } from "./components/Experience";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { LoadingOverlay } from "./components/LoadingOverlay";
import { SceneError } from "./components/SceneError";
import { ThemeToggle } from "./components/ThemeToggle";
import { usePrefersReducedMotion } from "./hooks/usePrefersReducedMotion";
import { useTheme } from "./hooks/useTheme";
import { DEFAULT_BADGE_EDITION, type BadgeEdition } from "./constants/badge";

const REPO_URL = "https://github.com/leereilly/h4x0r3d-badge";
const BADGE_URL = "https://badger.github.io/";
const TWEET_URL = "https://x.com/martinwoodward/status/1983906491292590455";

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
  const aboutDialog = useRef<HTMLDialogElement>(null);
  const aboutTrigger = useRef<HTMLButtonElement>(null);
  const [audioStatus, setAudioStatus] = useState("");
  const [edition, setEdition] = useState<BadgeEdition>(DEFAULT_BADGE_EDITION);
  const [videoActive, setVideoActive] = useState(false);
  const toggleVideo = useCallback(() => {
    setAudioStatus("");
    setVideoActive(active => !active);
  }, []);

  return (
    <div className="app">
      <nav className="nav" aria-label="Primary">
        <a className="wordmark" href={REPO_URL} aria-label="H4X0R3D BADGE home">
          <svg className="wordmark__icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path
              fill="currentColor"
              d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.65 7.65 0 0 1 8 3.86c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
            />
          </svg>
          <span>H4X0R3D BADGE</span>
        </a>
        <div className="nav__links">
          <label className="badge-edition" htmlFor="badge-edition">
            <span>Edition</span>
            <select
              id="badge-edition"
              aria-label="Badge edition"
              value={edition}
              onChange={event => {
                const value = event.target.value;
                if (value === "2025" || value === "2026") setEdition(value);
              }}
            >
              <option value="2025">2025</option>
              <option value="2026">2026</option>
            </select>
          </label>
          <button
            ref={aboutTrigger}
            className="nav__about"
            type="button"
            aria-haspopup="dialog"
            aria-controls="about-dialog"
            onClick={() => aboutDialog.current?.showModal()}
          >
            About
          </button>
          <a href="#hardware">Hardware</a>
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            GitHub
          </a>
          <ThemeToggle theme={theme} onToggle={toggle} />
        </div>
      </nav>

      <main className="layout">
        <section className="panel" id="about">
          <p className="eyebrow">Hackable Badge / {edition}</p>
          <h1 className="product">H4X0R3D BADGE</h1>
          <p className="lede">A programmable badge. Yours to hack.</p>

          <dl className="specs" id="hardware">
            {SPECS.map(([term, value]) => (
              <div className="specs__row" key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
            <div className="specs__row">
              <dt>Badge details</dt>
              <dd>
                <a href={BADGE_URL} target="_blank" rel="noreferrer">
                  Learn more about the badge ↗
                </a>
              </dd>
            </div>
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
            <Experience ref={experience} edition={edition} reducedMotion={reducedMotion} theme={theme} onAudioStatus={setAudioStatus}
              videoActive={videoActive} onToggleVideo={toggleVideo} />
          </ErrorBoundary>

          <LoadingOverlay />

          <div className="controls">
            <span className="controls__hint" role="status">
              {audioStatus || (videoActive ? "YOUTUBE ON BADGE · USE PLAYER CONTROLS" : "CLICK TO PLAY · DRAG TO ROTATE · DOUBLE-CLICK TO RESET")}
            </span>
            <button type="button" className="controls__reset" onClick={toggleVideo}
              aria-label={videoActive ? "Return to DOOM" : "Play Never Gonna Give You Up on badge"}>
              {videoActive ? "RETURN TO DOOM" : "PLAY VIDEO"}
            </button>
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
            The upper-right physical button opens GitHub Universe; the button directly
            underneath toggles Never Gonna Give You Up on the badge screen.
            Play video and Return to DOOM also work with Enter or Space.
            Click the badge for DOOM keyboard focus and sound. Escape opens the original menu.
            W/S or up/down move, A/D strafe, left/right turn, Shift runs, Space or Control fires,
            E opens doors, 1–7 select owned weapons, and Tab opens the automap.
            Tab is captured while playing; click outside the viewer to return to the page.
          </p>
        </section>
      </main>

      <dialog
        ref={aboutDialog}
        id="about-dialog"
        className="about-dialog"
        aria-labelledby="about-title"
        aria-describedby="about-origin"
        onClose={() => aboutTrigger.current?.focus({ preventScroll: true })}
      >
        <div className="about-dialog__header">
          <div>
            <p className="eyebrow">The origin story</p>
            <h2 id="about-title">A badge. But can it run Doom?</h2>
          </div>
          <button type="button" className="btn" autoFocus onClick={() => aboutDialog.current?.close()}>
            Close
          </button>
        </div>
        <p id="about-origin" className="about-dialog__origin">
          Someone nerd-sniped me into building Doom on a GitHub badge.
        </p>
        <figure className="tweet-card">
          <div className="tweet-card__author">
            <img
              className="tweet-card__avatar"
              src={`${import.meta.env.BASE_URL}images/martinwoodward-avatar.png`}
              width="40"
              height="40"
              alt=""
            />
            <div>
              <strong>Martin Woodward</strong>
              <span>@martinwoodward</span>
            </div>
          </div>
          <blockquote cite={TWEET_URL}>
            I will personally give a free ticket to the next GitHub Universe to the first
            person to share a UF2 with a playable version of Doom for the GitHub Universe
            2025 badge
          </blockquote>
          <a href={TWEET_URL} target="_blank" rel="noreferrer">
            <img
              src={`${import.meta.env.BASE_URL}images/martinwoodward-doom-badge.png`}
              width="552"
              height="409"
              alt="GitHub Universe 2025 badge with a blue GitHub lanyard, photographed by Martin Woodward."
            />
          </a>
          <figcaption>
            <time dateTime="2025-10-30">October 30, 2025</time>
            <a href={TWEET_URL} target="_blank" rel="noreferrer">View original post on X ↗</a>
          </figcaption>
        </figure>
        <a className="source-link" href={BADGE_URL} target="_blank" rel="noreferrer">
          Learn more about the badge <span aria-hidden="true">↗</span>
        </a>
      </dialog>

      <footer className="footer">
        <span>H4X0R3D BADGE · Interactive hardware showcase</span>
        <a href={REPO_URL} target="_blank" rel="noreferrer">
          github.com/leereilly/h4x0r3d-badge
        </a>
      </footer>
    </div>
  );
}
