import { useEffect } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { MODEL_CENTER } from "../constants/badge";

const MODEL_URL = `${import.meta.env.BASE_URL}models/github_hackable_badge.glb`;

interface BadgeModelProps {
  envMapIntensity?: number;
}

/**
 * Loads the badge GLB, shifts it so the model bounding-box centre sits at the
 * group origin, and enables shadow casting/receiving on every mesh.
 */
export function BadgeModel({ envMapIntensity = 1.0 }: BadgeModelProps) {
  const { scene } = useGLTF(MODEL_URL);

  useEffect(() => {
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (material && "envMapIntensity" in material) {
        material.envMapIntensity = envMapIntensity;
        material.needsUpdate = true;
      }
    });
  }, [scene, envMapIntensity]);

  return (
    <primitive object={scene} position={[-MODEL_CENTER[0], -MODEL_CENTER[1], -MODEL_CENTER[2]]} />
  );
}

useGLTF.preload(MODEL_URL);
