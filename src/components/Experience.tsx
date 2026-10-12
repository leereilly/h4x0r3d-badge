import { Suspense, forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { BadgeModel } from "./BadgeModel";
import { BadgeScreen } from "./BadgeScreen";
import { AUTO_SPIN, BADGE_EDITIONS, type BadgeEdition } from "../constants/badge";
import { SCENE_THEMES, type SceneTheme } from "../constants/theme";
import type { Theme } from "../hooks/useTheme";

export interface ExperienceHandle {
  resetView: () => void;
}

interface ExperienceProps {
  edition: BadgeEdition;
  reducedMotion: boolean;
  theme: Theme;
  onAudioStatus: (message: string) => void;
  videoActive: boolean;
  onToggleVideo: () => void;
}

/** Base yaw that presents the display/front face to the camera. */
const BASE_YAW = 0;
/** Starting yaw offset for the intro settle. */
const INTRO_OFFSET = 0.6;

/** Shared, render-loop-friendly interaction timestamp (ms). */
const lastInteraction = { value: 0 };
const resetRequest = { value: 0 };
const frontQuaternion = new THREE.Quaternion();

/**
 * Rotating badge rig. Plays a brief intro that settles onto the front face,
 * then a very gentle idle auto-spin that pauses while the user interacts and
 * resumes after a quiet period. Reduced motion snaps to the front face and
 * disables all automatic motion while leaving manual rotation intact.
 */
function BadgeRig({ edition, reducedMotion, theme, onAudioStatus, videoActive, onToggleVideo }: ExperienceProps) {
  const group = useRef<THREE.Group>(null);
  const model = useRef<THREE.Object3D>(null);
  const introDone = useRef(false);
  const resetSeen = useRef(resetRequest.value);
  const resetting = useRef(false);
  const { gl } = useThree();

  useEffect(() => {
    lastInteraction.value = performance.now();
    const g = group.current;
    if (!g) return;
    if (reducedMotion) {
      g.rotation.y = BASE_YAW;
      introDone.current = true;
    } else {
      g.rotation.y = BASE_YAW + INTRO_OFFSET;
      introDone.current = false;
    }
  }, [reducedMotion]);

  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    if (resetSeen.current !== resetRequest.value) {
      resetSeen.current = resetRequest.value;
      introDone.current = true;
      resetting.current = true;
    }
    if (resetting.current) {
      g.quaternion.slerp(frontQuaternion, reducedMotion ? 1 : 1 - Math.exp(-delta * 7));
      if (g.quaternion.angleTo(frontQuaternion) < 0.001) {
        g.quaternion.copy(frontQuaternion);
        resetting.current = false;
        lastInteraction.value = performance.now();
      }
      return;
    }
    if (reducedMotion || videoActive) return;
    if (document.activeElement === gl.domElement) lastInteraction.value = performance.now();

    if (!introDone.current) {
      // Exponential ease toward the base yaw (precise, non-bouncy).
      const remaining = BASE_YAW - g.rotation.y;
      g.rotation.y += remaining * Math.min(1, delta * 4.5);
      if (Math.abs(remaining) < 0.001) {
        g.rotation.y = BASE_YAW;
        introDone.current = true;
        lastInteraction.value = performance.now();
      }
      return;
    }

    const quietFor = performance.now() - lastInteraction.value;
    if (quietFor > AUTO_SPIN.resumeDelayMs) {
      g.rotation.y += AUTO_SPIN.speed * delta;
    }
  });

  return (
    <group ref={group}>
      <group scale={BADGE_EDITIONS[edition].scale}>
        <BadgeModel edition={edition} reducedMotion={reducedMotion} envMapIntensity={SCENE_THEMES[theme].envMapIntensity}
          onToggleVideo={onToggleVideo} modelRef={model} />
        <BadgeScreen edition={edition} onAudioStatus={onAudioStatus} videoActive={videoActive}
          reducedMotion={reducedMotion} modelRef={model} />
      </group>
    </group>
  );
}

function CameraReset({ controls, reducedMotion }: {
  controls: React.RefObject<OrbitControlsImpl>; reducedMotion: boolean;
}) {
  const { camera, gl } = useThree();
  const seen = useRef(resetRequest.value);
  const moving = useRef(false);
  const destination = useRef(new THREE.Vector3(0, 0.5, 26));
  const target = useRef(new THREE.Vector3());
  useEffect(() => {
    const reset = () => { resetRequest.value++; lastInteraction.value = performance.now(); };
    gl.domElement.addEventListener("dblclick", reset);
    return () => gl.domElement.removeEventListener("dblclick", reset);
  }, [gl]);
  useFrame((_, delta) => {
    const orbit = controls.current;
    if (!orbit) return;
    if (seen.current !== resetRequest.value) {
      seen.current = resetRequest.value;
      const position = camera.position.clone(), previousTarget = orbit.target.clone();
      orbit.enableDamping = false;
      orbit.reset();
      destination.current.copy(camera.position);
      target.current.copy(orbit.target);
      camera.position.copy(position);
      orbit.target.copy(previousTarget);
      orbit.update();
      orbit.enabled = false;
      moving.current = true;
    }
    if (!moving.current) return;
    const factor = reducedMotion ? 1 : 1 - Math.exp(-delta * 7);
    camera.position.lerp(destination.current, factor);
    orbit.target.lerp(target.current, factor);
    orbit.update();
    if (camera.position.distanceTo(destination.current) < 0.005) {
      camera.position.copy(destination.current);
      orbit.target.copy(target.current);
      orbit.update();
      orbit.enableDamping = true;
      orbit.enabled = true;
      moving.current = false;
      lastInteraction.value = performance.now();
    }
  });
  return null;
}

function Lighting({ t }: { t: SceneTheme }) {
  return (
    <>
      <ambientLight intensity={t.ambient} />
      <directionalLight
        position={[-6, 12, 10]}
        intensity={t.keyLight}
        color="#ffffff"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0002}
      >
        <orthographicCamera attach="shadow-camera" args={[-12, 12, 12, -12, 0.1, 50]} />
      </directionalLight>
      <directionalLight position={[11, 2, 9]} intensity={t.fillLight} color="#ffffff" />
      <directionalLight position={[-3, 4, -9]} intensity={t.rimLight} color="#ffffff" />
    </>
  );
}

/**
 * A studio environment generated entirely on the GPU from lightformers — no
 * external HDRI fetch, so core rendering is fully self-contained and offline
 * safe. Keyed by theme so the reflection map re-bakes on theme change.
 */
function StudioEnvironment({ t }: { t: SceneTheme }) {
  return (
    <Environment resolution={256} frames={1} environmentIntensity={t.envIntensity}>
      <color attach="background" args={[t.envBackdrop]} />
      {/* Broad soft key from upper-left. */}
      <Lightformer
        form="rect"
        intensity={2.2}
        color="#ffffff"
        position={[-5, 5, -4]}
        scale={[10, 10, 1]}
        rotation={[0, Math.PI / 6, 0]}
      />
      {/* Tall fill strip on the right edge for a clean specular. */}
      <Lightformer
        form="rect"
        intensity={1.6}
        color="#ffffff"
        position={[6, 1, 2]}
        scale={[3, 9, 1]}
        rotation={[0, -Math.PI / 3, 0]}
      />
      {/* Overhead softbox. */}
      <Lightformer
        form="rect"
        intensity={1.8}
        color="#ffffff"
        position={[0, 7, 1]}
        scale={[9, 3, 1]}
        rotation={[Math.PI / 2, 0, 0]}
      />
      {/* Gentle lower bounce. */}
      <Lightformer
        form="rect"
        intensity={0.7}
        color="#ffffff"
        position={[0, -6, 3]}
        scale={[10, 3, 1]}
        rotation={[-Math.PI / 2, 0, 0]}
      />
    </Environment>
  );
}

export const Experience = forwardRef<ExperienceHandle, ExperienceProps>(
  function Experience({ edition, reducedMotion, theme, onAudioStatus, videoActive, onToggleVideo }, ref) {
    const controls = useRef<OrbitControlsImpl>(null);
    const t = SCENE_THEMES[theme];

    useImperativeHandle(ref, () => ({
      resetView: () => {
        lastInteraction.value = performance.now();
        resetRequest.value++;
      },
    }));

    return (
      <Canvas
        shadows
        dpr={[1, 2]}
        gl={{ antialias: true, preserveDrawingBuffer: false }}
        camera={{ position: [0, 0.5, 26], fov: 30, near: 0.1, far: 200 }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = t.toneExposure;
        }}
      >
        <color attach="background" args={[t.background]} />

        <Lighting t={t} />

        <Suspense fallback={null}>
          <BadgeRig edition={edition} reducedMotion={reducedMotion} theme={theme} onAudioStatus={onAudioStatus}
            videoActive={videoActive} onToggleVideo={onToggleVideo} />
          <StudioEnvironment key={theme} t={t} />
        </Suspense>

        <ContactShadows
          position={[0, -6.1, 0]}
          scale={24}
          far={12}
          blur={t.contactShadow.blur}
          opacity={t.contactShadow.opacity}
          color={t.contactShadow.color}
          resolution={1024}
        />

        <OrbitControls
          ref={controls}
          makeDefault
          enablePan={false}
          enableZoom
          enableDamping
          dampingFactor={0.075}
          rotateSpeed={0.85}
          zoomSpeed={0.75}
          minDistance={17}
          maxDistance={40}
          minPolarAngle={Math.PI * 0.2}
          maxPolarAngle={Math.PI * 0.8}
          onStart={() => {
            lastInteraction.value = performance.now();
          }}
          onChange={() => {
            lastInteraction.value = performance.now();
          }}
          onEnd={() => {
            lastInteraction.value = performance.now();
          }}
        />
        <CameraReset controls={controls} reducedMotion={reducedMotion} />
      </Canvas>
    );
  },
);
