interface SceneErrorProps {
  onRetry: () => void;
}

/** Explicit, accessible error state shown when the 3D model fails to load. */
export function SceneError({ onRetry }: SceneErrorProps) {
  return (
    <div className="scene-error" role="alert">
      <div className="scene-error__card">
        <p className="scene-error__glyph" aria-hidden="true">
          ⚠
        </p>
        <h2 className="scene-error__title">Signal lost</h2>
        <p className="scene-error__body">
          The badge model couldn&apos;t be loaded. Check your connection and try again.
        </p>
        <button type="button" className="btn" onClick={onRetry}>
          Retry
        </button>
      </div>
    </div>
  );
}
