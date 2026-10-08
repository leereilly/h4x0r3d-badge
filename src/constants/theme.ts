import type { Theme } from "../hooks/useTheme";

export interface SceneTheme {
  /** Canvas clear / scene background colour (matches the page surface). */
  background: string;
  /** Overall intensity of the locally-generated studio environment. */
  envIntensity: number;
  /** Base colour of the generated environment backdrop (drives reflections). */
  envBackdrop: string;
  ambient: number;
  keyLight: number;
  fillLight: number;
  rimLight: number;
  toneExposure: number;
  contactShadow: {
    color: string;
    opacity: number;
    blur: number;
  };
  /** Material tuning so the badge reads cleanly against each background. */
  envMapIntensity: number;
}

/**
 * Studio-neutral render settings for each theme. Both are restrained and
 * editorial — the light theme is a warm paper studio, the dark theme a neutral
 * charcoal studio (no colour casts, no neon). The environment is generated
 * locally from lightformers, so rendering needs no external HDRI assets.
 */
export const SCENE_THEMES: Record<Theme, SceneTheme> = {
  light: {
    background: "#f4f2ed",
    envIntensity: 0.85,
    envBackdrop: "#d9d6cf",
    ambient: 0.55,
    keyLight: 2.1,
    fillLight: 0.9,
    rimLight: 1.0,
    toneExposure: 1.0,
    contactShadow: { color: "#3a362f", opacity: 0.42, blur: 2.6 },
    envMapIntensity: 1.0,
  },
  dark: {
    background: "#161616",
    envIntensity: 0.55,
    envBackdrop: "#2b2b2b",
    ambient: 0.42,
    keyLight: 2.3,
    fillLight: 0.8,
    rimLight: 1.3,
    toneExposure: 1.05,
    contactShadow: { color: "#000000", opacity: 0.6, blur: 2.4 },
    envMapIntensity: 1.15,
  },
};
