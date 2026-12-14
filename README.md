# Road Practice · תרגול נהיגה

Free drive connects central Tel Aviv to the fictional Olive Quarter. From Dizengoff, select Marina or another Olive Quarter destination and follow the route east along Sderot David HaMelekh. For a short trip in the other direction, start at Olive Orchard, select Dizengoff Square and drive straight west through the junction. All nine practice exercises still start in the original district.

The connection is fictional. [District coordinates](src/content/connection.ts) align the boulevard with a two-way road through the west wall of Olive Quarter. Each district retains its own local geometry, traffic and rules. [Connected navigation](src/sim/connected-navigation.ts) joins the two routes at the shared endpoint. When refreshing the map, check both approaches with `node --import tsx --test tests/connection.test.ts`.

![Approaching Dizengoff Square in the simulator](docs/verification/tel-aviv.jpg)

## Tel Aviv map

See the [street references and cockpit previews](docs/tel-aviv-references.md) for photo coverage, traffic behavior and limitations.

The local [map database](src/content/tel-aviv.json) is derived from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and distributed under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). It needs no runtime map service. East is positive X and south is positive Z, in metres from 32.0795° N, 34.774° E. The original Tel Aviv rectangle covers 4.33 km² including shoreline. Features crossing the boundary extend beyond the barriers for scenery.

The importer reads street centerlines, directions, lane counts, widths, speed tags, crossings, signals, paths, building outlines, business names and green spaces. Missing dimensions and limits use estimates by road class and building size. Facades, balconies, parking, curb paint, sign placement, signal timing, landscaping and ambient traffic are simulated. Terrain is flat. The model omits some service roads, construction changes, turn restrictions and multipolygon details. Use it for simulation only. The city checks speed, one-way travel, red lights and contacts. The detailed exercise assessments are specific to the practice district.

To refresh the data, use Python 3 with Shapely 2 and four OpenStreetMap XML extracts. The following bounding boxes give the input order for the [importer](tools/import-tel-aviv.py). Regenerating against newer data may change the street graph. Check the six routes and starting lane after an update.

```sh
python3 tools/import-tel-aviv.py northeast.osm southwest.osm northwest.osm southeast.osm
python3 tools/street-fronts.py
python3 tools/check-city-clearance.py --write
python3 tools/check-city-clearance.py
node tools/street-survey.mjs
```

| File | West, south, east, north |
| --- | --- |
| northeast.osm | 34.774,32.079,34.786,32.09 |
| southwest.osm | 34.762,32.069,34.774,32.079 |
| northwest.osm | 34.762,32.079,34.774,32.09 |
| southeast.osm | 34.774,32.069,34.786,32.079 |

### Checking city geometry

After changing Tel Aviv geometry, run `python3 tools/check-city-clearance.py` from the project root with Shapely 2 and the npm dependencies installed. The check runs the Three.js placement code in Node with canvas painting stubbed. It checks rotated fixture footprints, low static meshes, building outlines, parking, walking paths and ambient vehicle routes against the street network. It treats curbside parking separately from travel lanes. It excludes paint, curbs, the map boundary and overhead details.

Use `--write` to regenerate the offline corrections, then rerun without flags to verify them. The generator gives traffic controls priority, relocates props as units where possible and omits obstructing decorations. A null crossing entry disables the pedestrian queue when there is no clear approach on both sides. Road markings are independent. This is a static geometry check. Use `node tools/preview-tel-aviv.mjs` and `node tools/check-tel-aviv.mjs` for Chrome spot checks.

## Run locally

Use Node.js 22.12 or newer and a WebGL 2 browser. Use a touchscreen in landscape or a keyboard and mouse or trackpad.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. To run the production version, use `npm run build` followed by `npm run preview`. The production files in `dist/` can be served by a static HTTP server. The simulator serves its assets and WebAssembly file locally.

## Choose a drive

**Regular drive** lets you follow directions or explore without a time limit. Conditions change about every minute through clear skies, rain, haze, sunset and night. Choose immediate feedback or leave all feedback for the end. Select **Finish** to review the drive.

**Continuous practice** starts close to each maneuver. Select light, medium or busy traffic and 5, 10, 20 or unlimited attempts. A short prompt and attempt number appear in the cockpit. Release the controls between attempts. Each new start resets the pedals, gear, signals and camera. Esc opens the pause menu for a same-situation retry, a skip or a review. A serious collision ends the attempt and offers retry, review and, when available, the next attempt.

| Exercise | What changes between attempts |
| --- | --- |
| Roundabouts | Approach the neighborhood roundabout from any of four directions and take the requested first, second or third exit. Circulating gaps and pedestrian timing vary. |
| Unsignalized junctions | Drive straight through the school junction from either of two approaches with changing cross traffic. |
| Left turns | Take the left turn at the school junction with cross traffic and an oncoming car. |
| Lane changes | Move into the requested lane on either boulevard and hold it for a second. Adjacent traffic starts at varying distances. |
| Pedestrian crossings | Drive past one of four crossings, with people walking by or crossing from either side. |
| Parallel parking | Reverse into the marked gap on the right and brake once aligned. The same bay has different starting positions and passing traffic. |
| Speed & distance | Follow the lead car for 80 metres as its speed changes. |
| Urban traffic | Drive through a signalized junction behind another car, with varying traffic and signal timing. |
| Driving in rain | Turn right at the market lights on wet pavement with changing pedestrian and signal timing. |
| Mixed practice | Rotate through all nine exercises in shuffled order. |

### Feedback, replay and progress

**Immediate** shows brief messages as the simulator detects mistakes. **After each exercise** collects them until the maneuver ends. **End of session** keeps the drive quiet until review. The speed limit, vehicle instruments and collision stops remain active in every setting.

The summary lists detected mistakes separately from missed maneuvers. Expand an attempt to review individual moments, retry the same start, or select **Practice mistakes again** to repeat the affected scenarios as a set. **Continue practicing** starts a new set. In regular driving, use the replay on a specific mistake to retry that situation.

**Replay** shows up to ten seconds before and two seconds after a moment from above. The blue arrow tracks camera direction. Pause or drag the timeline to choose a point before the event, or retry from six seconds before it. Mid-drive retries open paused. The simulator reconstructs the original conditions and inputs up to takeover and counts only the newly driven portion. Loading can take longer later in a long drive. Recordings are temporary and disappear when you leave the session or start a new set.

**Progress** stores up to 500 results in this browser. Each exercise compares the latest 20 attempts with the preceding 20. Each skill compares opportunities, so one long drive can contribute several observations. The denominators show how many were actually measured. Skipped and unfinished attempts do not enter history.

These are simulator measurements. A clear result means the implemented checks found no mistakes. The [verification guide](docs/verification/README.md#assessment-regressions) lists the tests, sources and limits behind each check.

- **At junctions**, a full stop and giving way are separate decisions. Amber is assessed using the stopping room when green changes to amber, with more room needed in rain.
- **At crossings**, slow down even when the crossing looks empty. On the two-lane approach, slow with traffic in the next lane and stop if it stops before the crossing. Check for people approaching your path before moving again.
- **While following**, repeated gaps under one second count even when interrupted by brief recoveries. In rain, a sustained gap under 1.5 seconds also prompts coaching.
- **Before maneuvering**, signal in advance. A camera glance counts after about 26° for at least 0.1 seconds within the previous four seconds. It cannot establish what you saw. Lane-change checks apply to the two multilane boulevards.
- **In review**, coaching reminders appear after other findings. Speed and contact results use 100 m stretches, including partial stretches of at least 15 m or those with a detected issue.

The launcher offers English and Hebrew and remembers language, transmission, feedback, traffic and attempt settings. Minor bumps let you back away and continue. Neighborhood and traffic volumes are fictional.

### Explore the new streets

Use **Start from** to pick one of six districts or keep the random start. Choose **Marina** and set **South Pier** as the destination for a waterfront drive past the market and lighthouse. Choose **Cypress Drive** to practice holding a line through the wooded bends northwest of the roundabout.

![Quayside market, boats and lighthouse](docs/verification/harbor.png)

Choose **Kiln Row** for a narrow eastbound shopping street, **Circular Park** for a winding two-way drive around the green, or **Studio Mews** for the gallery district. Blue arrows mark one-way entrances. Red discs with white bars face approaching drivers at the prohibited end. Gold minimap arrows show the permitted direction. Navigation follows those restrictions and the dashboard warns if you drive against them.

The two east–west boulevards linking the promenade to Tower Square have two lanes in each direction. Broken white lines separate lanes going the same way and double lines divide opposing traffic.

## Controls

On touchscreens, turn the device sideways. Rotating back to portrait pauses the drive. Return to landscape and tap **Resume drive** to continue.

- Hold the large arrows to steer while pressing **GAS** or **BRAKE**. Brake pressure builds gradually to full strength.
- Tap the small arrows to signal or cancel. Tap the windshield for wipers and the map pin to choose a destination.
- Drag the road view to look around. Hold either eye for a 45° glance, or double-tap and hold for 90°. The crosshair centers the view.
- Use **R**, **N** and **D** for reverse, neutral and drive. In manual mode, tap **+** for first gear and use **+** and **−** to shift.

| Action | Keyboard or mouse |
| --- | --- |
| Accelerate and brake | **W** and **S**, or **↑** and **↓**. Hold **S** or **↓** to increase brake pressure gradually. **Space** requests full braking immediately. |
| Steer | **A** and **D**, or **←** and **→** |
| Look around and recenter | Drag in the cockpit. Hold **Q** or **E** to glance 45° left or right. Press twice quickly and hold the second press for a 90° look. Release to return to the previous view. Press **C** or double-click to center. |
| Turn signals | Press **Z** for left or **X** for right. Press the same key to cancel. The signal also cancels as you straighten out after a turn. |
| Reverse, neutral, forward drive | **R**, **N**, **F**. Brake before changing direction. |
| Assisted manual | Select **1–5** or use **J/L** to shift down/up. Select first gear to pull away. |
| Wipers and pause | **V** and **Esc** |

Regular drives have 28 marked crossings. Watch for people approaching the curb, especially when reversing. Drivers ease off when you signal and start pulling out, and brake for vehicles moving into their lane.

Short steering taps make smaller corrections as speed rises. The wheel, mirrors and driver’s view follow the steering and suspension. Watch for checker-painted speed humps near the school, the Old Quarter and the community center.

Passing traffic is audible to the left and right. Birds, neighborhood ambience, rain and wipers share the cockpit sound control. Leaving the window pauses the drive and its sound. Resume when you return, or choose **Retry this drive** to repeat the same traffic and weather sequence.

## Verification

```sh
npm test
npm run build
npm run test:browser
npm run test:mobile
npm run test:practice
npm run bench
```

The browser checks start a local production preview in a temporary Chrome profile. They use installed Google Chrome by default. Set `CHROME_PATH` to use a different Chromium executable. The benchmark takes about three minutes.

The simulation uses a 60 Hz clock, a four-wheel front-drive Jolt vehicle, and Three.js. See the [vehicle measurements, browser checks, and release limits](docs/verification/README.md).
