# Modular trio

Three software modular synths on one desk, modelled on the pocket operator modular 16, 170 and 400.
Patch them with cables, turn the knobs, program patterns and play the keys.

**[Play it in your browser](https://mvdokh.github.io/modular-trio/)** or **[download the Mac app](https://github.com/mvdokh/modular-trio/releases/latest)**.

![The three synths patched together](screenshot.png)

This is an unofficial recreation made for fun. It is not made by, or connected with, Teenage Engineering.

## The units

| | What it is | Sound |
|---|---|---|
| **16** | Four-track keyboard sequencer: 64 steps, 16 pattern slots, arpeggiator, scales, swing, effects | None of its own. It sends pitch and gate signals to the others |
| **170** | One-voice synth: square oscillator, lfo, filter, envelope, amplifier, speaker, and the same keyboard | Yes |
| **400** | Square, saw and sine oscillators, lfo, filter, two envelopes, two amplifiers, mixer, noise, random, 16-step sequencer, speaker | Yes |

Any output can go to any input, on any unit, including feedback loops. The engine works in volts, one sample at a time, so audio-rate modulation behaves as it would with real cables.

## How to play

- **Cables:** drag from jack to jack. Drag a plug away to unplug it.
- **Knobs:** drag up or down. Hold Shift for fine control, double-click to reset.
- **Keys:** `A` to `K` are keys 1 to 8 and `Q` to `I` are keys 9 to 16. Space is run.
- **Everything else:** press **How to play** in the toolbar for the full list of button combinations.

## Mac app

Needs macOS 14.5 or later, on Apple silicon or Intel. Unzip it and move it to Applications.

The app is not notarized by Apple, so macOS blocks it the first time you open a downloaded copy. To allow it, go to **System Settings > Privacy & Security** and press **Open Anyway**. Or build it yourself, which avoids the warning:

```bash
mac/build.sh
```

This needs only Apple's command line tools (`xcode-select --install`).

## What is a guess

The public guides do not give every value. I picked these so they play well. They are not measured on hardware:

- the ranges of the tempo, lfo, tuning, envelope and random rate knobs, and of the 16 pitch knobs
- which steps the 400's D1 to D4 inputs jump to (2, 3, 5 and 9)
- how the 16's track speed is set (run with + or -)

Midi out and the physical po sync voltage levels to other gear are not included.

## Files

- `docs/` is the whole website: `engine.js` is the sound, `patches.js` the starting patches, `index.html` the panels. No build step.
- `mac/` is the Mac app's window and menus, its icon, and the build script.
- `test/` measures the engine: `node test/engine.test.js`

## Sources

Teenage Engineering's guides for the [16](https://teenage.engineering/guides/po-modular/16), [170](https://teenage.engineering/guides/po-modular/170) and [400](https://teenage.engineering/guides/po-modular/400).
