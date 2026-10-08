import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ProgrammableScreen } from "../three/ProgrammableScreen";
import { createPlaceholderRenderer } from "../three/placeholderScreen";
import { computeScreenPlacement } from "../constants/badge";

interface BadgeScreenProps {
  reducedMotion: boolean;
}

/**
 * The dynamic programmable display. A single reusable {@link ProgrammableScreen}
 * drives a THREE.CanvasTexture mapped onto a plane positioned inside the badge
 * bezel. Swapping the renderer (future content prompts) updates it live.
 */
export function BadgeScreen({ reducedMotion }: BadgeScreenProps) {
  const placement = useMemo(() => computeScreenPlacement(), []);

  const screen = useMemo(() => {
    const instance = new ProgrammableScreen({
      width: 1024,
      height: Math.round(1024 / computeScreenPlacement().aspect),
      static: false,
      renderer: createPlaceholderRenderer({ label: "H4X0R3D", status: "READY" }),
    });
    return instance;
  }, []);

  useEffect(() => {
    screen.setStatic(reducedMotion);
    if (!reducedMotion) screen.start();
    return () => {
      screen.stop();
    };
  }, [screen, reducedMotion]);

  useEffect(() => {
    return () => screen.dispose();
  }, [screen]);

  return (
    <mesh position={placement.position}>
      <planeGeometry args={[placement.width, placement.height]} />
      <meshStandardMaterial
        map={screen.texture}
        emissive={new THREE.Color(0x3fb950)}
        emissiveMap={screen.texture}
        emissiveIntensity={0.65}
        toneMapped={false}
        roughness={0.32}
        metalness={0.05}
      />
    </mesh>
  );
}
