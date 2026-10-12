import { useEffect, useMemo, useRef } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { DoomScreen } from "../three/DoomScreen";
import { BadgeVideo } from "./BadgeVideo";
import { BADGE_EDITIONS, computeScreenPlacement, type BadgeEdition } from "../constants/badge";

export function BadgeScreen({ edition, onAudioStatus, videoActive, reducedMotion, modelRef }: {
  edition: BadgeEdition; onAudioStatus: (message: string) => void;
  videoActive: boolean; reducedMotion: boolean; modelRef: React.RefObject<THREE.Object3D>;
}) {
  const placement = useMemo(() => {
    const badge = BADGE_EDITIONS[edition];
    return computeScreenPlacement(badge.opening, badge.center, badge.inset, badge.forwardOffset);
  }, [edition]);
  const material = useRef<THREE.MeshBasicMaterial>(null);
  const doom = useRef<DoomScreen | null>(null);
  const { gl } = useThree();

  useEffect(() => {
    const screen = new DoomScreen(gl.domElement, onAudioStatus);
    doom.current = screen;
    const target = material.current!;
    target.map = screen.texture;
    target.needsUpdate = true;
    return () => {
      target.map = null;
      doom.current = null;
      screen.dispose();
    };
  }, [gl, onAudioStatus]);

  useEffect(() => {
    doom.current?.setSuspended(videoActive);
  }, [videoActive, gl, onAudioStatus]);

  return (
    <group position={placement.position}>
      <mesh visible={!videoActive}>
        <planeGeometry args={[placement.width, placement.height]} />
        <meshBasicMaterial ref={material} color="white" toneMapped={false} side={THREE.FrontSide} />
      </mesh>
      {videoActive && <BadgeVideo placement={placement} reducedMotion={reducedMotion}
        modelRef={modelRef} onStatus={onAudioStatus} />}
    </group>
  );
}
