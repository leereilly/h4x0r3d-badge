import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { BadgeButtons } from "../three/BadgeButtons";
import { BADGE_EDITIONS, type BadgeEdition } from "../constants/badge";

class TestCanvas extends EventTarget {
  style = { cursor: "" };
  captures = new Set<number>();
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 100, height: 100 };
  }
  setPointerCapture(id: number) { this.captures.add(id); }
  releasePointerCapture(id: number) { this.captures.delete(id); }
  hasPointerCapture(id: number) { return this.captures.has(id); }
  focus() {}
}

function pointer(target: EventTarget, type: string, x = 50, id = 1, button = 0) {
  const event = new Event(type, { cancelable: true });
  Object.assign(event, { clientX: x, clientY: 50, pointerId: id, button });
  target.dispatchEvent(event);
  return event;
}

const disposables: BadgeButtons[] = [];
afterEach(() => {
  disposables.splice(0).forEach(buttons => buttons.dispose());
  vi.unstubAllGlobals();
});

function setup(edition: BadgeEdition = "2026", reducedMotion = false) {
  const canvas = new TestCanvas();
  const windowEvents = new EventTarget();
  const documentEvents = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("window", windowEvents);
  vi.stubGlobal("document", documentEvents);
  const scene = new THREE.Group();
  const button = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.5));
  button.name = THREE.PropertyBinding.sanitizeNodeName(
    edition === "2026" ? "Black tactile control up" : "BUTTON \u2022 UP",
  );
  const other = button.clone();
  other.name = THREE.PropertyBinding.sanitizeNodeName(
    edition === "2026" ? "Black tactile control down" : "BUTTON \u2022 DOWN",
  );
  other.position.x = 2;
  scene.add(button, other);
  for (const [index, name] of (edition === "2026"
    ? ["Black tactile control left", "Black tactile control middle", "Black tactile control right"]
    : ["BUTTON \u2022 A", "BUTTON \u2022 B", "BUTTON \u2022 C"]).entries()) {
    const extra = button.clone();
    extra.name = THREE.PropertyBinding.sanitizeNodeName(name);
    extra.position.x = -2 - index * 2;
    scene.add(extra);
  }
  scene.updateMatrixWorld(true);
  const camera = new THREE.OrthographicCamera(-3, 3, 3, -3, 0.1, 20);
  camera.position.z = 10;
  camera.updateMatrixWorld(true);
  const navigate = vi.fn();
  const toggleVideo = vi.fn();
  const buttons = new BadgeButtons(scene, camera, canvas, edition, reducedMotion, navigate, toggleVideo);
  disposables.push(buttons);
  return { canvas, windowEvents, documentEvents, button, other, buttons, navigate, toggleVideo };
}

describe("physical badge buttons", () => {
  it.each(["2025", "2026"] as const)("depresses the %s cap while held and navigates only after its release animation", edition => {
    const { canvas, windowEvents, button, buttons, navigate } = setup(edition);
    const original = button.position.clone();
    const originalScale = button.scale.clone();
    expect(pointer(canvas, "pointerdown").defaultPrevented).toBe(true);
    for (let i = 0; i < 20; i++) buttons.update(1 / 60);
    expect(button.position.z).toBeCloseTo(original.z - 0.045 / BADGE_EDITIONS[edition].scale, 4);
    expect(button.scale.x).toBeLessThan(originalScale.x);
    expect(navigate).not.toHaveBeenCalled();
    expect(canvas.captures.has(1)).toBe(true);
    pointer(windowEvents, "pointerup");
    expect(navigate).not.toHaveBeenCalled();
    for (let i = 0; i < 40; i++) buttons.update(1 / 60);
    expect(button.position.equals(original)).toBe(true);
    expect(button.scale.equals(originalScale)).toBe(true);
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("https://githubuniverse.com");
    expect(canvas.captures.size).toBe(0);
  });

  it.each(["2025", "2026"] as const)("plays video after the %s second button springs back without navigating", edition => {
    const { canvas, windowEvents, other, buttons, navigate, toggleVideo } = setup(edition);
    pointer(canvas, "pointerdown", 83.33);
    buttons.update(0.1);
    expect(other.position.z).toBeLessThan(0);
    expect(toggleVideo).not.toHaveBeenCalled();
    pointer(windowEvents, "pointerup", 83.33);
    expect(toggleVideo).not.toHaveBeenCalled();
    buttons.update(1);
    expect(other.position.z).toBe(0);
    expect(navigate).not.toHaveBeenCalled();
    expect(toggleVideo).toHaveBeenCalledOnce();
    pointer(canvas, "pointerdown", 83.33);
    pointer(windowEvents, "pointerup", 83.33);
    buttons.update(1);
    expect(toggleVideo).toHaveBeenCalledTimes(2);
  });

  it.each([50, 83.33])("cancels the action at x=%s on release outside, cancellation, focus or visibility loss", x => {
    for (const reason of ["pointercancel", "blur", "outside", "hidden", "lostpointercapture"]) {
      const { canvas, windowEvents, documentEvents, button, other, buttons, navigate, toggleVideo } = setup();
      pointer(canvas, "pointerdown", x);
      buttons.update(0.1);
      if (reason === "outside") pointer(windowEvents, "pointerup", 99);
      else if (reason === "hidden") {
        documentEvents.visibilityState = "hidden";
        documentEvents.dispatchEvent(new Event("visibilitychange"));
      } else if (reason === "lostpointercapture") {
        pointer(canvas, reason, x);
      } else {
        pointer(windowEvents, reason, x);
      }
      buttons.update(1);
      expect(button.position.z).toBe(0);
      expect(other.position.z).toBe(0);
      expect(navigate).not.toHaveBeenCalled();
      expect(toggleVideo).not.toHaveBeenCalled();
      buttons.dispose();
    }
  });

  it("leaves the three lower buttons action-free", () => {
    const { canvas, windowEvents, buttons, navigate, toggleVideo } = setup();
    pointer(canvas, "pointerdown", 16.67);
    buttons.update(0.1);
    pointer(windowEvents, "pointerup", 16.67);
    buttons.update(1);
    expect(navigate).not.toHaveBeenCalled();
    expect(toggleVideo).not.toHaveBeenCalled();
  });

  it("ignores secondary presses and unrelated pointer releases", () => {
    const { canvas, windowEvents, button, buttons, navigate } = setup();
    expect(pointer(canvas, "pointerdown", 50, 1, 2).defaultPrevented).toBe(false);
    buttons.update(1);
    expect(button.position.z).toBe(0);
    pointer(canvas, "pointerdown");
    pointer(windowEvents, "pointerup", 50, 2);
    buttons.update(1);
    expect(button.position.z).toBeLessThan(0);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("leaves ordinary badge dragging untouched and shows a pointer over buttons", () => {
    const { canvas } = setup();
    pointer(canvas, "pointermove");
    expect(canvas.style.cursor).toBe("pointer");
    pointer(canvas, "pointermove", 99);
    expect(canvas.style.cursor).toBe("");
    expect(pointer(canvas, "pointerdown", 99).defaultPrevented).toBe(false);
  });

  it("does not click a button through an opaque part of the badge", () => {
    const { canvas, button } = setup();
    const blocker = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.5));
    blocker.position.z = 1;
    button.parent!.add(blocker);
    blocker.updateMatrixWorld(true);
    expect(pointer(canvas, "pointerdown").defaultPrevented).toBe(false);
  });

  it("reports a missing physical button rather than silently disabling it", () => {
    const { canvas, button } = setup();
    const scene = button.parent!;
    scene.remove(button);
    expect(() => new BadgeButtons(
      scene, new THREE.PerspectiveCamera(), canvas, "2026", false, vi.fn(), vi.fn(),
    )).toThrow('Missing physical button "Black tactile control up"');
  });

  it.each([50, 83.33])("snaps the button at x=%s down and up with reduced motion", x => {
    const { canvas, windowEvents, button, other, buttons, navigate, toggleVideo } = setup("2026", true);
    const cap = x === 50 ? button : other;
    pointer(canvas, "pointerdown", x);
    buttons.update(0);
    expect(cap.position.z).toBeCloseTo(-0.045 / 80);
    pointer(windowEvents, "pointerup", x);
    buttons.update(0);
    expect(cap.position.z).toBe(0);
    expect(x === 50 ? navigate : toggleVideo).toHaveBeenCalledOnce();
  });

  it("restores geometry, pointer capture, cursor and listeners on disposal", () => {
    const { canvas, button, buttons, navigate } = setup();
    pointer(canvas, "pointermove");
    pointer(canvas, "pointerdown");
    buttons.update(0.1);
    buttons.dispose();
    expect(button.position.z).toBe(0);
    expect(button.scale.x).toBe(1);
    expect(canvas.style.cursor).toBe("");
    expect(canvas.captures.size).toBe(0);
    expect(pointer(canvas, "pointerdown").defaultPrevented).toBe(false);
    buttons.update(1);
    expect(navigate).not.toHaveBeenCalled();
  });
});
