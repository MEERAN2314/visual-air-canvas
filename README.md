# Visual Air Canvas

![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white) ![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white) ![MediaPipe](https://img.shields.io/badge/MediaPipe-hand_tracking-0097a7?logo=mediapipe&logoColor=white) ![Works offline](https://img.shields.io/badge/works-offline-1fa35c)

Draw in the air with your hand. A webcam tracks your fingers and the app turns a pinch into a pen stroke. Switch on superpowers and hand signs set off fire, lightning, lasers and more. Everything runs in the browser on your own computer: no server, no account, and no internet after setup.

<p align="center">
  <img src="docs/images/demo.webp" width="720" alt="Demo: hand signs set off fire, a shockwave, lightning, a laser, ice, claws, an aura, a Kamehameha and bullets">
</p>

## Screenshots

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/images/start.webp" alt="Start screen with Start camera and Use a mouse buttons"><br><b>Start screen</b></td>
    <td width="50%" align="center"><img src="docs/images/drawing.webp" alt="A house, sun and rainbow drawn on the blackboard"><br><b>Drawing on the blackboard</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="docs/images/3d.webp" alt="A cube, a spiral and a ball drawn in 3D"><br><b>3D drawing</b></td>
    <td width="50%" align="center"><img src="docs/images/letters.webp" alt="Colouring in the letter A"><br><b>Letter tracing</b></td>
  </tr>
</table>

## Run it

You need Node 22 or newer, and internet for the first two commands only.

```bash
npm install
npm run setup   # downloads the models (about 135 MB) into public/
npm run dev     # works offline from here on
```

Open the address it prints. The camera only works on `localhost` or over HTTPS, so opening it from a phone through your computer's IP address won't work.

## Hand controls

| Do this | What happens |
|---|---|
| Pinch thumb and index finger | Draw, or use the selected tool |
| Let go | Lift the pen |
| Open palm | Erase |
| Fist | Pause |
| Hover over a button, or pinch on it | Press it |
| Second hand | Press buttons while the first hand draws |
| Pinch with both hands (select tool) | Move, resize and rotate |
| In 3D: reach forward or pull back | Draw nearer or farther |
| In 3D: pinch with both hands | Turn and zoom the view |

The pen follows the tip of your pointer finger. If you'd rather not pinch, choose **Settings > Draw by > Pointing** to draw whenever only that finger is up.

A short guide appears the first time you start and the first time you open 3D. Replay either from the **?** button.

The mouse can draw and use every tool too. Only superpowers need the camera.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `D` / `E` / `V` | Draw / erase / select |
| `T` | Turn the view (3D) |
| `[` / `]` | Smaller / bigger brush |
| `Cmd/Ctrl+Z` | Undo |
| `Cmd/Ctrl+Shift+Z` or `Cmd/Ctrl+Y` | Redo |
| `Cmd/Ctrl+S` | Save a picture |
| `Delete` or `Backspace` | Delete what's selected |
| Left / right arrow | Change slide |
| `Esc` | Stop a replay, leave superpowers or close a panel |

## Superpowers

Press the lightning button with the camera on. Drawing pauses, and hand signs become powers:

<table>
  <tr>
    <td width="33%" align="center"><img src="docs/images/power-fire.jpg" alt="Flames rising from a fist"><br><b>Fire</b></td>
    <td width="33%" align="center"><img src="docs/images/power-shockwave.jpg" alt="Rings of light bursting from an open hand"><br><b>Shockwave</b></td>
    <td width="33%" align="center"><img src="docs/images/power-shield.jpg" alt="A glowing shield over an open palm"><br><b>Shield</b></td>
  </tr>
  <tr>
    <td width="33%" align="center"><img src="docs/images/power-lightning.jpg" alt="Lightning joining two pointing fingers"><br><b>Lightning</b></td>
    <td width="33%" align="center"><img src="docs/images/power-laser.jpg" alt="A red beam from a pointing finger"><br><b>Laser</b></td>
    <td width="33%" align="center"><img src="docs/images/power-web.jpg" alt="A web shot across the screen"><br><b>Web</b></td>
  </tr>
  <tr>
    <td width="33%" align="center"><img src="docs/images/power-ice.jpg" alt="Ice shards and frost on the screen edges"><br><b>Ice</b></td>
    <td width="33%" align="center"><img src="docs/images/power-claws.jpg" alt="Three green blades and slash marks"><br><b>Claws</b></td>
    <td width="33%" align="center"><img src="docs/images/power-aura.jpg" alt="Golden rays from a raised thumb"><br><b>Hero aura</b></td>
  </tr>
  <tr>
    <td width="33%" align="center"><img src="docs/images/power-kamehameha.jpg" alt="A wide blue beam from two hands"><br><b>Kamehameha</b></td>
    <td width="33%" align="center"><img src="docs/images/power-bullets.jpg" alt="Bullet holes and cracks in the screen"><br><b>Bullets</b></td>
    <td width="33%" align="center"><img src="docs/images/superpowers.webp" alt="The bar of hand signs along the bottom of the app"><br><b>Sign guide on screen</b></td>
  </tr>
</table>

These pictures show the app's real effects over an illustrated hand instead of a webcam.

| Hand sign | Power |
|---|---|
| Fist | Fire, which builds as you hold it |
| Fist, then open your hand | Shockwave |
| Open palm | Shield |
| Point one finger, thumb tucked in | Lightning. Point with both hands to join them |
| Point with your thumb out | Laser |
| First and little finger up | Web |
| Two fingers up | Ice |
| Three fingers up | Claws. Swipe fast to slash |
| Thumbs up | Hero aura |
| Hold both hands together to charge, then push forwards or sideways | Kamehameha |
| Touch pointer finger to thumb, then flick it out | Energy bullets that crack the screen |

Tips:

- **Kamehameha:** keep your open hands side by side with a small gap, so the camera sees both. Charge for about a second, then push. Towards the camera fills the screen; any other direction fires a beam that way.
- **Bullets:** wait for the glow between finger and thumb before you flick. Each flick fires three, and the holes fade after 15 seconds.
- **Shockwave:** the longer you hold the fist, the bigger the blast.
- **Lightning or laser:** only your thumb tells them apart, so tuck it in fully or stick it well out.

Each power shakes the picture in its own way, while the buttons stay still. The bar along the bottom shows every sign and can be hidden. Press **Photo** to save a picture with the effects in it, and **Exit** or `Esc` to go back to drawing.

If your system is set to reduce motion, the shaking is off and flashes are smaller.

## Features

- Five brushes, eight colours, undo and redo, PNG export
- Camera, whiteboard, blackboard or transparent background
- Superpowers: 11 hand-sign effects, from fire and lightning to a Kamehameha
- Tidy shapes: rough circles, boxes, triangles and lines become clean ones
- Handwriting to text (English)
- Slides: draw over PDFs and pictures
- Replay, with export to video
- 3D drawing with shaded lines, shadows, ready-made solids and a depth gauge. With a mouse, scroll for depth and right-drag to turn
- Games: guess my drawing, and letter tracing
- Voice commands (English): colours and brushes by name, "draw", "eraser", "select", "undo", "redo", "clear", "save", "replay", "bigger", "smaller", "next", "previous", "camera", "whiteboard" and "blackboard"

Drawings are not saved between visits. Save a picture before closing the tab.

## How it fits together

- `src/engine/` runs outside React at the screen's frame rate. `engine.ts` turns hands or the mouse into actions, `tracker.ts` wraps MediaPipe, and `gestures.ts`, `shapes.ts`, `geometry.ts`, `document.ts` and `replay.ts` are plain logic with tests.
- Superpowers are also in `src/engine/`: `poses.ts` reads hand signs, `powers.ts` runs and paints each power, `fx.ts` has the glows, beams and particles, and `shake.ts` moves the picture.
- `src/features/` holds slides, guided lessons, games, voice and handwriting. The models run in `ai.worker.ts` so drawing stays smooth.
- `src/actions.ts` is what buttons, shortcuts and voice all call.
- `src/ui/` is the React interface, and `src/store.ts` holds shared settings.

```bash
npm test        # logic tests, no camera needed
npm run build   # static site in dist/, for any HTTPS host
```

Models: MediaPipe Hand Landmarker, and `quickdraw-mobilevit-small`, `trocr-small-handwritten` and `whisper-tiny.en` from Hugging Face.
