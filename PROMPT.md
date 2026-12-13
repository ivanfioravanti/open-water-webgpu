# Open Water challenge

Build your own version of **Open Water**, a 101-second interactive ocean film rendered in real time with WebGPU. Aim for the most realistic water, wildlife and camera motion you can achieve. Make the viewer feel the weight of a humpback hitting the ocean and, a minute and a half later, the weight of a single drop.

This is a standalone brief distilled from the original build and its follow-up requests. The shared shots and times make it possible to compare different models. Choose your own rendering techniques, composition, lighting, geometry and sound.

## Start from scratch

Work in a new, empty project folder. Use this file as your only input from the reference repository. Leave its code, shaders, HTML bundle, images and README unopened until your version is complete. If you received this file in a checkout, write your version in a separate folder and leave the checkout intact.

Implement, run and refine the film. Deliver working code. Use original assets or assets you have permission to redistribute, and credit any external material. Render the scene in 3D with WebGPU. A prerecorded movie or a sequence of stills cannot substitute for the live scene.

## Direct the film

| Seconds | Shot | What the viewer should see |
| --- | --- | --- |
| 0–8 | Breach | Float just above the swell at golden hour. A sailboat gives a sense of scale. A humpback rises clear of the water, turns and falls back. Let spray, foam and the spreading wake tell us how heavy she is. |
| 8–16 | Dive | Cross the waterline through her bubbles and swim alongside her. Let the light, visibility and sound change as the camera submerges. |
| 16–40 | Reef | Peel away toward a coral channel. Schools of small fish split around coral heads. A green turtle glides past. Give a blacktip reef shark a close broadside pass around 33 seconds. |
| 40–72 | Wreck | Rise above the reef to reveal a sunken pirate galleon. Pass close enough to see where coral has taken hold on weathered timber, torn canvas and rigging. Pull back to show the whole wreck. |
| 72–81 | Reunion | Find the mother again, now swimming with her calf toward shafts of light. Keep their silhouettes distinct. |
| 81–91 | An ocean in a drop | Pull back in one continuous move. Reveal the still-moving whales and reef inside a refracting drop of water hanging from the sailboat’s rope. Show twisted fibers against a softly focused sunset. |
| 91–101 | Return | The neck stretches and breaks. Follow the falling drop to the sea. At about 93.6 seconds it lands, sending up a tiny crown and a rebound. Let the ripples spread beneath a quiet serif *The End*, then fade the sea and sound away. |

## Make it convincing

- Let the camera ride the water. Give long swells and short ripples different rhythms. Reflections and foam should follow the surface as it changes.
- Keep scale consistent. As visual guides, use a 14 m adult, a 5 m calf, a 1 m turtle shell, roughly 2 m reef sharks and a 28 m ship. Keep most schooling fish smaller than a diver’s hand.
- Watch how the animals propel themselves. Whale flukes beat vertically, shark tails sweep sideways, and turtles alternate powerful front-flipper strokes with long glides. Avoid intersections with the camera, reef and hull.
- Use depth, moving caustics, shadows and suspended particles to help the viewer judge distance. Keep both whales readable through the curved drop.
- Give the sound a sense of perspective, from the surface wash to muffled water and whale calls. Leave a moment of quiet before the drop lands.

## Deliver and test

1. Provide editable source, a short README and a standalone `dist/open-water.html` that runs offline in a WebGPU browser. Include build instructions if needed. Show a helpful message when WebGPU is unavailable.
2. Start automatically, muted. Support **Space** for pause and resume, **Home** for replay, **M** for sound, and **1** through **5** for breach, dive, reef, wreck and finale. Allow looking around and zooming. Let controls disappear during playback.
3. Show the name of the AI model that built this version in a small, readable overlay in the top-left corner. Keep it visible during playback and on paused frames, even with the controls hidden. If the model name is unavailable, use an editable `Unknown model` label until the user supplies it.
4. Support `?at=SECONDS&paused` for repeatable comparisons. Opening `dist/open-water.html?at=33.5&paused` should show the shark pass immediately. A direct jump should match normal playback.
5. Run the full journey where WebGPU is available. Check landscape and portrait framing, overlay legibility, replay, seeking and the transition into the drop. Fix problems you find. Report what you tested and anything you could not verify.

## Compare versions

Give each model the same brief, tools, time budget and number of revision rounds. Record the model name and settings. View the results on the same device, browser and viewport. Watch each film in motion first, then compare these frames with the controls hidden.

| Time for `?at=` | Look for |
| --- | --- |
| `4.1` | Whale anatomy, spray, horizon and scale against the sailboat |
| `13` | Underwater light and the whale’s swimming posture |
| `24.5` | Turtle proportions and variety of reef life |
| `33.5` | Shark silhouette, apparent size and distance from the lens |
| `44` | Scale of the wreck and how it sits on the seabed |
| `78` | Separation and movement of the mother and calf |
| `88.4` | Rope fibers, contact with the drop and the living scene inside |
| `94` | Splash, reflected light and the first expanding waves |

For each version, note one detail that feels real, one moment that breaks the illusion, and any visible stutter or rendering errors. If you measure frame rate, include the hardware and render resolution.
