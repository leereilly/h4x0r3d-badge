# H4X0R3D badge / DOOM

<p align="center"><img src="public/images/badge-doom-spin.webp" width="50%"></p>

The React / R3F viewer supports the **2025 and 2026 badges**, with **2026 selected
by default**. Use the Edition dropdown in the header to switch models. Both run
the original DOOM engine locally on their physical displays; switching editions
preserves the running game, audio and camera controls.
DOOM needs no iframe, streaming service or replacement game data. An optional
second-button mode embeds the official YouTube video on the badge (see below).
The original 320×200 indexed image is expanded into one reusable, nearest-filtered
sRGB texture and stretched to fill each badge's display, without black sidebars
or cropping the game. The rest of the model and studio are unchanged.
A single screen plane avoids overlapping geometry and depth-buffer blocks when
rotating the miniature badge. Depth testing / bezel occlusion remain enabled.

## Run and play

```sh
npm install
npm run dev
# or: npm run build && npm run preview
npm test
npm run typecheck
```

Browser regression functions are in `scripts/validate-doom-{browser,depth,presentation,failures}.js`.
Run them with Playwright's `browser_run_code` using the file path after starting
the preview server on port 4173. The failures suite additionally uses Vite dev
on 5183 and a static deployment rooted at `/badge/` on 4174. Inspection hooks
are injected only into isolated test contexts; the app exposes no mutable engine
global. Screenshots are written to the existing `.playwright-mcp/` evidence folder.
The hidden-document listener is simulated in headless Chromium (which keeps
its documents visible), rather than claiming an actual background-tab transition.

Click the badge to focus the keyboard and enable sound. The original title /
attract sequence starts automatically. **Escape → New Game → Knee-Deep in the
Dead → difficulty** starts E1M1. Loading, errors and retry instructions appear
on the physical screen. Click the badge to retry a failed game load.

All five physical buttons press inward while held and spring back on release.
The upper-right button opens [GitHub Universe](https://githubuniverse.com/)
after its release animation; releasing outside the button cancels navigation.
Reduced motion snaps between pressed and released states.

### Second button: Never Gonna Give You Up

Press the physical button **directly underneath the upper-right Universe button**
(`down` in 2026, `DOWN` in 2025) to play Rick Astley's
**Never Gonna Give You Up**, official YouTube ID `dQw4w9WgXcQ`, **on the badge's
screen**, not in another tab. The action waits for a successful release and
the cap's spring-back; releasing elsewhere, pointer cancellation, lost capture,
blur or a hidden document cancels it. Press it again to return to DOOM.
The viewer's **PLAY VIDEO / RETURN TO DOOM** button supplies the same action
for keyboard users (Enter / Space).

Video mode freezes the badge's idle spin, pauses DOOM's clock, releases held
game keys and suspends its audio while retaining the game engine, framebuffer
and session state. Manual drag outside the player / zoom / RESET still work. Returning destroys
the embedded player (including its audio) and resumes the same DOOM session;
switching editions preserves the current game and video player.
Reduced motion disables video autoplay: use YouTube's Play button. Otherwise
autoplay with sound is requested, **not guaranteed**; browser activation policies,
YouTube consent and sign-in rules may still require pressing Play.
Hidden documents pause the video without automatically restarting it.

YouTube is cross-origin and **cannot be painted into a WebGL texture**.
A Drei `Html transform` CSS-3D iframe follows the measured screen position,
aspect and camera perspective on both editions. Backface hiding and a
opaque-model centre raycast prevent showing/interacting with the player through
the badge's rear or an obstructed screen. Unlike the DOOM texture, a DOM iframe
cannot provide per-pixel WebGL depth/bezel occlusion: at steep angles its edges
may overlap the bezel, or the whole player may hide when its centre is occluded.
The clear 2026 housing is excluded from occlusion; its WebGL tint/reflections
cannot be composited over a cross-origin DOM player.
YouTube retains its own controls and letterboxing; zoom in for smaller controls.

Only the optional video mode contacts YouTube: a privacy-enhanced
`youtube-nocookie.com` embed and the official IFrame Player API. No video or
music is downloaded, bundled or proxied by this repository. Network / blocker
timeouts and YouTube playback errors appear on the screen with **Retry video**,
and RETURN TO DOOM remains available. Deployment must allow YouTube frames,
the official API script and a valid cross-origin referrer (error 153 otherwise).
Video availability, embedding permissions, regional restrictions and autoplay
are controlled by YouTube; this app cannot bypass them.

Run `scripts/validate-badge-buttons.js` and `scripts/validate-badge-video.js` with
Playwright's code runner against Vite on **5173**. The deterministic fixtures test
both button editions, actual plane/iframe alignment, cancellation, preserved DOOM,
audio suspension, keyboard toggling, reduced motion, backside hiding, hidden-tab
pause, error/retry and player disposal. They **do not claim streamed playback**.
The video script also runs an unmocked YouTube probe and reports `playbackVerified`
and any blocking status. In the validation environment, both official YouTube
embed hosts refused this video with error 150; the error/return UX passed, but
real streamed playback could not be verified there. There is no external-link
fallback or substitution for the requested video.

| Keys | Action |
| --- | --- |
| W / Up, S / Down | Forward, backward |
| A, D | Strafe left, right |
| Left, Right | Turn |
| Either Shift | Run |
| Space / either Control | Fire |
| E | Use / open doors |
| 1–7 | Select weapons you actually own |
| Escape, Enter, arrows | Original menus |
| Tab | Automap |
| − / + | Original view size |

Pointer / trackpad dragging still rotates the badge, scrolling / pinching still
zooms; **double-click** or RESET smoothly restores the front and camera without
restarting DOOM. There is no game mouse input or pointer lock. Click outside the
viewer to return keyboard control to the page (Tab is the game's automap while
focused). Blur, focus loss and hidden tabs release keys; hidden tabs pause the
35 Hz engine and audio without accumulating elapsed simulation time. Reduced
motion disables badge animation, not game simulation. Sound requires a user
gesture and **HTTPS or localhost** for the local OPL AudioWorklet.

## Animated badge capture

[`public/images/badge-doom-spin.webp`](public/images/badge-doom-spin.webp) is an
800×800, eight-second, 30 fps infinite loop of the 2026 badge rotating a full
right-swipe turn with native DOOM attract-demo gameplay, in the light studio
without the ground shadow (the interactive scene is unchanged).
The rotation wraps continuously; the recorded gameplay repeats at the loop boundary.

To recreate it, start Vite on `127.0.0.1:5173`, then run
`node scripts/capture-badge-webp.js`. Requires Chrome, an existing Playwright
installation and libwebp's `img2webp`. Set `PLAYWRIGHT_MODULE` to an existing
Playwright `index.mjs` if it is not locally installed, and `CHROME_PATH` if Chrome
is not at the default macOS location. The script isolates capture-only inspection,
steps the native game at 35 Hz, verifies gameplay and swipe direction, and removes
its repository-local `.badge-capture` working files on completion.

## Deployment and local assets

The header's **About** button opens the origin story in a keyboard-accessible
dialog (Close or Escape returns focus to About), including on mobile. About and
the specifications link to [the badge documentation](https://badger.github.io/).
The dialog quotes [Martin Woodward's public challenge](https://x.com/martinwoodward/status/1983906491292590455)
as selectable text in a theme-aware card, with author attribution, the October 30,
2025 date and a link to the original post. `public/images/martinwoodward-doom-badge.png`
contains only the badge photo, cropped from the previously captured post screenshot
without its text, X interface or baked-in white rounded borders.
`public/images/martinwoodward-avatar.png` restores the author's avatar from the same
capture. Both images are served locally using Vite's deployment base.
Run `scripts/validate-about-browser.js` with Playwright's `browser_run_code` against
the preview on port 4173 to check desktop/mobile layouts, both themes, photo
loading, focus trapping/restoration and isolation from DOOM keyboard input.

Vite's relative base supports subdirectory deployment. Publish the **whole**
`dist/`, including `doom/`, not just the JS bundle. Runtime fetches are same-origin:
`DOOM1.WAD`, `wasmdoom.wasm`, `wasmdoom.music.wasm`, the worklet and original model.
No external game host is required. Keep the distribution, source and notices
downloadable alongside the game. Asset recreation, requiring Python 3:

```sh
python3 scripts/prepare-doom-assets.py
```

The script verifies SHA-256 of both release binaries and the original distribution,
then extracts the WAD without executing its DOS installer. It also acquires the
corresponding source, excluding unrelated WADs, and the historical legal notice.
Generated files are bundled so normal builds do **not** access the Internet.

## Copyright and redistribution — read before publishing

**DOOM game data is not GPL or public domain.** `public/doom/DOOM1.WAD` is the
unmodified original shareware 1.9 WAD, 4,196,020 bytes, MD5
`f0cefca49926d00903cf57551d901abe`. It comes from the complete unmodified
[`doom19s.zip`](https://ftp.fu-berlin.de/pc/games/idgames/idstuff/doom/doom19s.zip),
preserved at `public/doom/doom19s.zip`, SHA-256
`cacf0142b31ca1af00796b4a0339e07992ac5f21bc3f81e7532fe1b5e1b486e6`.
DOOM / artwork / music / sound are © id Software. No registered or commercial
episodes are included.

`public/doom/SHAREWARE-NOTICE.txt` reproduces the original limited-use agreement
and John Carmack's clarification that the shareware WAD is freely distributable,
from Debian's historical `doom-wad-shareware 1.9.fixed-2` copyright file:
[archived source patch](https://archive.debian.org/debian/pool/non-free/d/doom-wad-shareware/doom-wad-shareware_1.9.fixed-2.diff.gz).
The original distribution does not contain a `LICENSE.DOC`; this notice is not
an invented license or a grant of unrestricted commercial rights. The agreement
prohibits modifying / deriving game assets and charging or receiving consideration
for receipt or use without id's prior written consent. This integration is intended
for **free access**. Paid / restricted / otherwise incompatible deployments need
the operator's lawful arrangement or id's consent; consult the actual terms.
The WAD is kept legally separate from the GPL engine.

**Engine and audio host:** [wasmdoom v0.0.2](https://github.com/theMagicalKarp/wasmdoom/releases/tag/v0.0.2),
source commit `3edb40afadefe6b2d2955e02fa83b74f1b89bc7f`, derived from id's
original DOOM source, GPL-2.0-or-later. The OPL synthesizer's notices are in
`src/music/opl/LICENSE` inside the source archive. Original notices are retained
in the vendored ABI files; our audio host / worklet adaptations remain GPL.
`public/doom/GPL-2.0.txt` and `public/doom/wasmdoom-source.zip` supply the license
and complete corresponding upstream engine / music / host source and build recipes
(unrelated game data excluded). Our modified host source is `src/doom/` and
`src/three/DoomScreen.ts`; distribute this repository's corresponding integration
source with modified host bundles under GPL-2.0-or-later as well.
`npm run build` automatically packages the complete modified host, configuration,
tests, scripts and this README into `public/doom/integration-source.tar`, also
published in `dist/doom/`. Keep that archive alongside the binaries.

Pinned release SHA-256:

* Engine: `caa3d9152830738325d0b0b2b1448c4cef25edeed1e3a5f979f6c7bbfada1683`
* Music: `09f1c044366c65fb3981906854951b5efb076018274d7589fe4edbf6d67de338`

No Freedoom assets are used or redistributed by this integration.

## Validation and known limitations

The automated tests instantiate the **real bundled engine** and original WAD,
enter E1M1 via menus, exercise movement / strafing / weapons / firing and synthesize
nonzero original MUS / GENMIDI music. Browser validation covers original title,
E1M1, door opening, walking / running / strafing / turning, ammo consumption,
owned weapon selection, nonzero local OPL music and decoded SFX, focus / blur
release, hidden-listener pause, independent 35 Hz timing, high DPI, backside
occlusion, smooth camera / rig reset, unchanged-frame upload avoidance, local
subdirectory deployment, resource errors / retry and StrictMode / disposal.
The depth regression compares bright native framebuffer samples against projected
WebGL pixels at nine yaw / pitch combinations (including ±80° yaw and ±40° pitch)
on both editions to catch the previously reported black rectangles. It also
switches 2026 → 2025 → 2026 and verifies that the game and audio context survive.

Sound is authenticated through real browser audio-buffer energy and worklet
output, not a claim of human listening. Real Safari / Firefox / mobile-device
QA is not yet performed. Native shareware title / attract demos and unavailable
weapons behave as in DOOM. Save slots are session-memory only, not persisted
across reloads. Existing Vite large-bundle warnings and dependency audit findings
are not resolved by this game integration.
