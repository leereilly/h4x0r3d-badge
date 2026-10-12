import { useEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { DoomScreen } from "../three/DoomScreen";
import { BADGE_EDITIONS, computeScreenPlacement, type BadgeEdition } from "../constants/badge";

export function BadgeScreen({ edition, onAudioStatus }: {
  edition: BadgeEdition; onAudioStatus: (message: string) => void;
}) {
  const placement = useMemo(() => {
    const badge = BADGE_EDITIONS[edition];
    return computeScreenPlacement(badge.opening, badge.center, badge.inset, badge.forwardOffset);
  }, [edition]);
  const material = useRef<THREE.MeshBasicMaterial>(null);
  const { gl } = useThree();

  useEffect(() => {
    const screen = new DoomScreen(gl.domElement, onAudioStatus);
    const target = material.current!;
    target.map = screen.texture;
    target.needsUpdate = true;
    return () => {
      target.map = null;
      screen.dispose();
    };
  }, [gl, onAudioStatus]);

  return (
    <group position={placement.position}>
      <mesh>
        <planeGeometry args={[placement.width, placement.height]} />
        <meshBasicMaterial ref={material} color="white" toneMapped={false} side={THREE.FrontSide} />
      </mesh>
    </group>
  );
}
