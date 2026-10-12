import { useEffect } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { BADGE_EDITIONS, DEFAULT_BADGE_EDITION, type BadgeEdition } from "../constants/badge";

interface BadgeModelProps {
  edition: BadgeEdition;
  envMapIntensity?: number;
}

/**
 * Loads the badge GLB, shifts it so the model bounding-box centre sits at the
 * group origin, and enables shadow casting/receiving on every mesh.
 */
export function BadgeModel({ edition, envMapIntensity = 1.0 }: BadgeModelProps) {
  const badge = BADGE_EDITIONS[edition];
  const { scene } = useGLTF(`${import.meta.env.BASE_URL}models/${badge.modelFile}`);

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
    <primitive object={scene} position={[-badge.center[0], -badge.center[1], -badge.center[2]]} />
  );
}

useGLTF.preload(`${import.meta.env.BASE_URL}models/${BADGE_EDITIONS[DEFAULT_BADGE_EDITION].modelFile}`);
