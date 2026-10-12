import { useEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { BADGE_EDITIONS, DEFAULT_BADGE_EDITION, type BadgeEdition } from "../constants/badge";
import { BadgeButtons } from "../three/BadgeButtons";

interface BadgeModelProps {
  edition: BadgeEdition;
  reducedMotion: boolean;
  envMapIntensity?: number;
  onToggleVideo: () => void;
  modelRef: React.RefObject<THREE.Object3D>;
}

/**
 * Loads the badge GLB, shifts it so the model bounding-box centre sits at the
 * group origin, and enables shadow casting/receiving on every mesh.
 */
export function BadgeModel({ edition, reducedMotion, envMapIntensity = 1.0, onToggleVideo, modelRef }: BadgeModelProps) {
  const badge = BADGE_EDITIONS[edition];
  const gltf = useGLTF(`${import.meta.env.BASE_URL}models/${badge.modelFile}`);
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const { camera, gl } = useThree();
  const buttons = useRef<BadgeButtons | null>(null);

  useEffect(() => {
    const interaction = new BadgeButtons(
      scene, camera, gl.domElement, edition, reducedMotion,
      url => window.location.assign(url),
      onToggleVideo,
    );
    buttons.current = interaction;
    return () => {
      buttons.current = null;
      interaction.dispose();
    };
  }, [scene, camera, gl, edition, reducedMotion, onToggleVideo]);

  useFrame((_, delta) => buttons.current?.update(delta));

  useEffect(() => {
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = true;
      object.receiveShadow = true;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material.name === badge.screenArtworkMaterial) object.visible = false;
        if (material instanceof THREE.MeshStandardMaterial) {
          material.envMapIntensity = envMapIntensity;
          material.needsUpdate = true;
        }
      }
    });
  }, [scene, badge, envMapIntensity]);

  return (
    <primitive ref={modelRef} object={scene} position={[-badge.center[0], -badge.center[1], -badge.center[2]]} />
  );
}

useGLTF.preload(`${import.meta.env.BASE_URL}models/${BADGE_EDITIONS[DEFAULT_BADGE_EDITION].modelFile}`);
