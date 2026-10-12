import { useEffect, useMemo, useRef, useState } from "react";
import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { ScreenPlacement } from "../constants/badge";
import { YouTubePlayback, youtubeEmbedURL } from "../three/youtube";

function VideoPlayer({ reducedMotion, onStatus }: {
  reducedMotion: boolean;
  onStatus: (message: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [autoplay] = useState(() => !reducedMotion && !document.hidden);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    // YouTube owns this DOM node (destroy removes it); React owns only its host.
    const iframe = document.createElement("iframe");
    iframe.title = "Rick Astley — Never Gonna Give You Up (YouTube on badge)";
    iframe.src = youtubeEmbedURL(window.location.origin, autoplay);
    iframe.allow = "autoplay; encrypted-media; picture-in-picture";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    host.current!.appendChild(iframe);
    const player = new YouTubePlayback(iframe, autoplay, onStatus, setError);
    iframe.onerror = () => {
      player.dispose();
      const message = "YouTube frame could not load. Check your connection or content blocker.";
      setError(message);
      onStatus(message);
    };
    return () => {
      player.dispose();
      iframe.onerror = null;
      iframe.remove();
    };
  }, [attempt, onStatus, autoplay]);

  return <>
    <div ref={host} className="badge-video__host" style={{ display: error ? "none" : "block" }} />
    {error && <div className="badge-video__error" role="alert">
      <strong>YouTube unavailable</strong>
      <p>{error}</p>
      <button type="button" onClick={() => { setError(""); setAttempt(value => value + 1); }}>
        Retry video
      </button>
      <p>Use RETURN TO DOOM or the second physical button to return.</p>
    </div>}
  </>;
}

export function BadgeVideo({ placement, reducedMotion, modelRef, onStatus }: {
  placement: ScreenPlacement;
  reducedMotion: boolean;
  modelRef: React.RefObject<THREE.Object3D>;
  onStatus: (message: string) => void;
}) {
  const group = useRef<THREE.Group>(null);
  const content = useRef<HTMLDivElement>(null);
  const { camera } = useThree();
  const vectors = useMemo(() => ({
    position: new THREE.Vector3(), direction: new THREE.Vector3(),
    normal: new THREE.Vector3(), camera: new THREE.Vector3(), ray: new THREE.Raycaster(),
  }), []);

  useFrame(() => {
    if (!group.current || !content.current || !modelRef.current) return;
    group.current.updateWorldMatrix(true, false);
    vectors.position.setFromMatrixPosition(group.current.matrixWorld);
    camera.getWorldPosition(vectors.camera);
    vectors.direction.copy(vectors.camera).sub(vectors.position);
    vectors.normal.set(0, 0, 1).transformDirection(group.current.matrixWorld);
    let hidden = vectors.normal.dot(vectors.direction) <= 0;
    if (!hidden) {
      const distance = vectors.direction.length();
      vectors.direction.negate().normalize();
      vectors.ray.set(vectors.camera, vectors.direction);
      const hit = vectors.ray.intersectObject(modelRef.current, true).find(hit => {
        const mesh = hit.object as THREE.Mesh;
        const material = Array.isArray(mesh.material)
          ? mesh.material[hit.face?.materialIndex ?? 0] : mesh.material;
        // The 2026 clear housing covers the display but must not hide it.
        if (material && (!material.visible || (material.transparent && material.opacity < 1) ||
          (material instanceof THREE.MeshPhysicalMaterial && material.transmission > 0))) return false;
        for (let object: THREE.Object3D | null = hit.object; object; object = object.parent) {
          if (!object.visible) return false;
        }
        return true;
      });
      hidden = !!hit && hit.distance < distance - 0.0001;
    }
    content.current.style.visibility = hidden ? "hidden" : "visible";
    content.current.inert = hidden;
    content.current.setAttribute("aria-hidden", String(hidden));
  });

  return (
    <group ref={group}>
      {/* 400 makes Html's CSS pixels equal local units before this explicit scale. */}
      <Html transform distanceFactor={400} scale={placement.width / 640}
        zIndexRange={[4, 1]} style={{ backfaceVisibility: "hidden" }}>
        <div ref={content} className="badge-video" style={{ width: 640, height: 640 / placement.aspect }}>
          <VideoPlayer reducedMotion={reducedMotion} onStatus={onStatus} />
        </div>
      </Html>
    </group>
  );
}
