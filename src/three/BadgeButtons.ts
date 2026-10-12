import * as THREE from "three";
import { BADGE_EDITIONS, type BadgeEdition } from "../constants/badge";

interface PointerSurface extends EventTarget {
  style: { cursor: string };
  getBoundingClientRect(): { left: number; top: number; width: number; height: number };
  setPointerCapture(id: number): void;
  releasePointerCapture(id: number): void;
  hasPointerCapture(id: number): boolean;
  focus(options?: FocusOptions): void;
}

interface ButtonCap {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  scale: THREE.Vector3;
  center: THREE.Vector3;
  progress: number;
  opensUniverse: boolean;
  playsVideo: boolean;
}

export class BadgeButtons {
  private readonly caps: ButtonCap[] = [];
  private readonly targets = new Map<THREE.Object3D, ButtonCap>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly originalCursor: string;
  private active: { cap: ButtonCap; pointerId: number } | null = null;
  private pending: ButtonCap | null = null;

  constructor(
    private readonly scene: THREE.Object3D,
    private readonly camera: THREE.Camera,
    private readonly canvas: PointerSurface,
    private readonly edition: BadgeEdition,
    private readonly reducedMotion: boolean,
    private readonly navigate: (url: string) => void,
    private readonly toggleVideo: () => void,
  ) {
    this.originalCursor = canvas.style.cursor;
    const names = edition === "2026"
      ? ["up", "down", "left", "middle", "right"].map(name => `Black tactile control ${name}`)
      : ["UP", "DOWN", "A", "B", "C"].map(name => `BUTTON \u2022 ${name}`);
    names.forEach((name, index) => {
      const mesh = scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
      if (!(mesh instanceof THREE.Mesh)) {
        throw new Error(`Missing physical button "${name}" in the ${edition} badge model.`);
      }
      mesh.geometry.computeBoundingBox();
      const center = mesh.geometry.boundingBox!.getCenter(new THREE.Vector3())
        .multiply(mesh.scale).applyQuaternion(mesh.quaternion);
      const cap: ButtonCap = {
        mesh, center, position: mesh.position.clone(), scale: mesh.scale.clone(),
        progress: 0, opensUniverse: index === 0, playsVideo: index === 1,
      };
      this.caps.push(cap);
      this.targets.set(mesh, cap);
      if (edition === "2026") {
        const collar = scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(
          name.replace("Black tactile control", "Metal button collar"),
        ));
        if (collar) this.targets.set(collar, cap);
      }
    });
    // Capture before OrbitControls / DOOM so a button press is not a drag or game input.
    canvas.addEventListener("pointerdown", this.onDown, { capture: true });
    canvas.addEventListener("pointermove", this.onMove, { capture: true });
    canvas.addEventListener("pointerleave", this.onLeave);
    canvas.addEventListener("lostpointercapture", this.onCancel);
    window.addEventListener("pointerup", this.onUp, { capture: true });
    window.addEventListener("pointercancel", this.onCancel, { capture: true });
    window.addEventListener("blur", this.cancel);
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  private hit(event: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.pointer.set(
      (event.clientX - rect.left) / rect.width * 2 - 1,
      -(event.clientY - rect.top) / rect.height * 2 + 1,
    );
    this.scene.updateWorldMatrix(true, true);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObject(this.scene, true).find(intersection => {
      for (let object: THREE.Object3D | null = intersection.object; object; object = object.parent) {
        if (!object.visible) return false;
      }
      return true;
    });
    if (!hit || !hit.face || hit.face.normal.z <= 0) return;
    return this.targets.get(hit.object);
  }

  private onDown = (raw: Event) => {
    const event = raw as PointerEvent;
    if (event.button !== 0 || this.active) return;
    const cap = this.hit(event);
    if (!cap) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.pending = null;
    this.active = { cap, pointerId: event.pointerId };
    this.canvas.focus({ preventScroll: true });
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.style.cursor = "pointer";
  };

  private onMove = (raw: Event) => {
    if (this.active) {
      raw.stopImmediatePropagation();
      return;
    }
    this.canvas.style.cursor = this.hit(raw as PointerEvent) ? "pointer" : this.originalCursor;
  };

  private onLeave = () => {
    if (!this.active) this.canvas.style.cursor = this.originalCursor;
  };

  private onUp = (raw: Event) => {
    const event = raw as PointerEvent;
    if (!this.active || event.pointerId !== this.active.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const { cap } = this.active;
    const releasedOver = this.hit(event);
    this.release();
    this.pending = releasedOver === cap && (cap.opensUniverse || cap.playsVideo) ? cap : null;
    this.canvas.style.cursor = releasedOver ? "pointer" : this.originalCursor;
  };

  private release() {
    const active = this.active;
    this.active = null;
    if (active && this.canvas.hasPointerCapture(active.pointerId)) {
      this.canvas.releasePointerCapture(active.pointerId);
    }
  }

  private cancel = () => {
    this.pending = null;
    this.release();
    this.canvas.style.cursor = this.originalCursor;
  };

  private onCancel = (raw: Event) => {
    if (this.active?.pointerId === (raw as PointerEvent).pointerId) this.cancel();
  };

  private onVisibility = () => {
    if (document.visibilityState === "hidden") this.cancel();
  };

  update(delta: number) {
    for (const cap of this.caps) {
      const target = this.active?.cap === cap ? 1 : 0;
      const factor = this.reducedMotion ? 1 : 1 - Math.exp(-delta * (target ? 32 : 22));
      cap.progress = THREE.MathUtils.lerp(cap.progress, target, factor);
      if (Math.abs(cap.progress - target) < 0.001) cap.progress = target;
      const compression = cap.progress * 0.055;
      cap.mesh.scale.copy(cap.scale);
      cap.mesh.scale.x *= 1 - compression;
      cap.mesh.scale.y *= 1 - compression;
      cap.mesh.position.copy(cap.position).addScaledVector(cap.center, compression);
      cap.mesh.position.z -= cap.progress * 0.045 / BADGE_EDITIONS[this.edition].scale;
    }
    if (this.pending?.progress === 0) {
      const cap = this.pending;
      this.pending = null;
      if (cap.opensUniverse) this.navigate("https://githubuniverse.com");
      else this.toggleVideo();
    }
  }

  dispose() {
    this.cancel();
    for (const cap of this.caps) {
      cap.mesh.position.copy(cap.position);
      cap.mesh.scale.copy(cap.scale);
    }
    this.canvas.removeEventListener("pointerdown", this.onDown, { capture: true });
    this.canvas.removeEventListener("pointermove", this.onMove, { capture: true });
    this.canvas.removeEventListener("pointerleave", this.onLeave);
    this.canvas.removeEventListener("lostpointercapture", this.onCancel);
    window.removeEventListener("pointerup", this.onUp, { capture: true });
    window.removeEventListener("pointercancel", this.onCancel, { capture: true });
    window.removeEventListener("blur", this.cancel);
    document.removeEventListener("visibilitychange", this.onVisibility);
  }
}
