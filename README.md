# Open Water

**Coding agents** — If asked to `Implement https://github.com/ivanfioravanti/open-water-webgpu`, start with [AGENTS.md](AGENTS.md) before viewing the reference film or its source.

Follow a humpback from a golden-hour breach to a coral reef and a sunken galleon in this 101-second interactive film. WebGPU renders the ocean and wildlife in real time.

**Try it with another model.** Give your coding agent this instruction in an empty project folder. The [challenge brief](PROMPT.md) includes the shot list and eight timestamps for side-by-side comparisons.

```text
Read only https://raw.githubusercontent.com/ivanfioravanti/open-water-webgpu/main/PROMPT.md
from the reference repository. Build and test your own version from scratch in this folder.
Leave the reference code and images unopened until your version is complete.
```

![A humpback breaches beside a sailboat as sunlight catches the spray](docs/images/breach.jpg)

## Watch offline

Open [the standalone HTML file](dist/open-water.html) on GitHub and click **Download raw file**. Open the downloaded file in a browser with WebGPU and hardware acceleration enabled. It starts muted. Press **M** for sound or **F** for fullscreen.

The camera dives through the bubbles and swims alongside the whale. Around 16 seconds in, it turns toward a coral channel with schools of fish, green turtles and blacktip reef sharks. A blacktip crosses the lens around 33 seconds. The camera then rises over the reef and passes close to the stern of a sunken pirate galleon.

<p>
  <img src="docs/images/reef.jpg" width="49%" alt="A green turtle, blue tangs and reef sharks above a coral channel">
  <img src="docs/images/wreck.jpg" width="49%" alt="The galleon rests on the reef with a torn pirate flag above its stern">
</p>

## An Ocean in a Drop

At 72 seconds the camera leaves the wreck to meet the humpback and her calf. The reef curves into a single drop hanging from the sailboat’s rope. As the camera pulls back, the twisted strands and the twine binding come into focus against a sunlit sail. The drop falls into the sunset sea, sending ripples across the water as *The End* appears. The title holds on black until you replay the film.

<p>
  <img src="docs/images/reunion.jpg" width="49%" alt="The mother humpback and her calf swim together above the wreck">
  <img src="docs/images/drop.jpg" width="49%" alt="The whales and reef appear inside a drop hanging from a rope at sunset">
</p>

Press **5** during playback to watch the ending. Press **M** to hear the whale calls, the score and the drop hitting the water. Enable **Loop film** in settings for a fade back to the opening.

## Controls

Move the pointer or tap to reveal the controls.

- **1** through **5** jump to Breach, Dive, Reef, Wreck and Finale. While paused, each opens a still view of that chapter. **5** frames the hanging drop.
- **S** jumps to the shark approach, or to the broadside view while paused.
- **Home** replays the journey from the surface. **Space** pauses, resumes or restarts after the title.
- Drag or use the arrow keys to look around. Scroll or pinch to zoom. Double-click or press **R** to recenter. The camera gradually recenters during the reunion and locks for the macro shot.
- **M** toggles sound. **F** toggles fullscreen on supported devices.
- The settings panel controls lighting, swell, ripples, surface camera height and the sailboat.

## Source

Open [index.html](index.html) to run from source. Run `node check.mjs` to test geometry, camera motion and the finale. Run `node bundle.mjs` to rebuild the standalone file. No packages are required. For a particular moment, append a time in seconds to the URL, such as `?at=4.1&paused`, `?at=13&paused`, `?at=33.3&paused` or `?at=88.4&paused`. Use `?at=72` to start at the reunion or `?loop` to play continuously.

The GPU evaluates three wavelength bands of a directional ocean spectrum using inverse Fourier transforms. The floating camera and sailboat sample low-frequency modes from the same spectrum. A cached cloud lighting map, layered coastal terrain and a separate sailboat render supply surface reflections.

The camera and whale follow timed curves. The breach uses partial slow motion. The wake, foam and spray follow the whale's changing contact with the sea. Short bursts of windblown droplets also follow breaking wave crests. Underwater, vertex shaders animate the tail strokes, flippers and fins. A height map guides the animals over the reef.

The GPU generates a seamless relief texture for coral cups, sponge pores, shell chips and sand. Filtered copies reduce shimmer in distant colonies. Surface detail on the animals follows their movements, including the folds of the whale's throat and the growth lines on the turtle shells.

Separate shadow maps capture the stationary reef and moving animals. Sunlight refracted by the simulated waves creates moving patterns on the swimmers and seabed. The underwater light shafts use these same patterns and shadows. The renderer calculates scattered light at one third of the screen resolution along each axis, then uses depth to preserve edges around nearby swimmers.

The tilted galleon rests in a sand channel. Its hull, galleries, rigging and torn sails share a single mesh. Knots and rust stains follow individual planks. The renderer checks terrain tiles and individual swimmers against the camera view, retaining offscreen swimmers that can cast a visible shadow.

During the finale the ocean simulation eases into slow motion. The drop samples the live underwater image before tone mapping. Its curved surface refracts the scene and reflects the sunset. The rope, neck of the drop, splash and reflected waves are procedural shader effects. Once the drop hits the sea, the renderer skips the underwater passes. Light transport, the macro optics and fluid motion are approximations.

The Web Audio API synthesizes the surf, calls and stereo score locally. The impact sound follows the film clock even when playback slows down. No audio files or remote assets are needed.

## Scale and visual references

The scene uses metres. The adult humpback measures about 13.7 m from snout to fluke tip along the body axis. Her calf measures about 5.3 m. Green turtle shells measure 0.86–1.03 m long, the five blacktips span 1.74–1.99 m from nose to tail, and the schooling fish range from about 9 to 26 cm. The galleon measures about 28 m including the bowsprit. The geometry and surface patterns are generated locally.

- The whale's shape and markings draw on [NOAA's humpback whale profile](https://www.fisheries.noaa.gov/species/humpback-whale).
- The turtle's head, shell plates and flippers follow [FAO's identification guide](https://www.fao.org/4/y0870e/y0870e64.pdf#page=12) and the [U.S. Fish and Wildlife Service's green turtle profile](https://www.fws.gov/species/green-sea-turtle-chelonia-mydas).
- The shark model uses [Garrick's specimen measurements in NOAA Fisheries Circular 445, table 48](https://repository.library.noaa.gov/view/noaa/5775/noaa_5775_DS1.pdf#page=111). The scene features larger adults near the upper end of [Georgia Aquarium's size range](https://www.georgiaaquarium.org/animal/blacktip-reef-shark/).
- The wreck is a fictional pirate ship inspired by the silhouette of the [Maritime Museum of San Diego's San Salvador](https://sdmaritime.org/visit/the-ships/san-salvador/).
- The reef draws on [Ocean Geographic's reef photography](https://www.ogsociety.org/journal/featured-articles/362-alive-and-kicking.html) and [the table coral Acropora hyacinthus](https://www.coralsoftheworld.org/species_factsheets/species_factsheet_summary/acropora-hyacinthus/).
