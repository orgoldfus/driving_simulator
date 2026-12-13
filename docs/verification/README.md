# Driving simulator verification

## Continuous practice

[Session summary](practice-summary.png) · [Replay and takeover](practice-replay.png) · [Progress](practice-history.png)

Run `npm run build` and `npm run test:practice` to exercise the production UI with a temporary Chrome profile. Set `CAPTURE_DIR` to an existing directory to retain the screenshots. The check drives through a junction, checks feedback timing, repeats the mistake, takes over a replay at tick 60, reloads to check progress, switches to Hebrew, changes exercise in a mixed set and reviews a regular drive.

The tests in `tests/drills.test.ts` check seeded starting positions, traffic separation and actual drives for each exercise. `tests/assessment.test.ts` covers individual decisions and repeated warnings. `tests/practice.test.ts` checks exercise rotation, history windows and a changed decision after takeover. `tests/replay.test.ts` compares reconstructed simulation state, including traffic, navigation, vehicle inputs and a collision.

## Assessment regressions

Run `npm test` for the full simulation suite. For a focused run use `node --import tsx --test tests/safety.test.ts tests/assessment.test.ts tests/traffic.test.ts tests/practice.test.ts`. For the production interface run `npm run build`, then `npm run test:browser`, `npm run test:practice` and `npm run test:mobile`. The browser scripts start local Vite preview servers and require Chrome.

[Safety fixtures](../../tests/safety.test.ts) feed controlled world samples through the rule engine and the practice assessment together. The Cedar fixture supplies the traffic model's counterfactual target speeds. The paired Market South test drives the Jolt vehicle from the same custom start with seed 11, using the parking scenario to keep other actors distant. [Assessment fixtures](../../tests/assessment.test.ts) isolate timing and scoring. [Traffic tests](../../tests/traffic.test.ts) check pedestrian movement and obstruction directly. The earlier driving checks below describe separate runs.

| Decision | Safe control | Unsafe control and expected result |
| --- | --- | --- |
| Market signals | Brake and leave on green, or clear an unavoidable amber | Cross on avoidable amber and receive one signal failure. Red and red-amber still fail. An amber already in progress without observed onset receives no credit. |
| Cedar stop sign | Stop before the line, then proceed without forcing another driver to brake | Cut off traffic from either side after stopping and receive a stop pass plus a yield failure. Rolling through adds a separate stop failure. |
| Skyline Avenue crossing | Match the other lane’s slowdown or stop before the stripes. Ignore opposing traffic, roadside vehicles and stops beyond the crossing. | Continue past a slowing or stopped vehicle in the other lane and receive a crossing failure, even without a visible pedestrian. Test both directions, history and retry eligibility. |
| Pedestrian restart | Wait until a departing pedestrian has safely cleared the vehicle path | Start across a walker’s path from the far side or block the walker after entry. Revise the same encounter if obstruction occurs after provisional credit. Multiple findings for one passage count as one skill failure. |
| Empty crossing | Slow early, approach cautiously, or stop before entry | Maintain speed or briefly accelerate and return to cruising speed. Braking on the stripes comes too late. |
| Following | Recover from a cut-in or maintain a wider wet-road gap | Oscillate around one second and receive one short-gap finding. Sustained narrow wet gaps receive separate coaching. |
| Lane changes | Correct position and return without crossing the line | Move a corner of the vehicle into an occupied gap, including during an aborted change. Check both directions. |
| Indicators and camera | Indicate before onset and sustain a recent glance | Same-tick signaling, a one-frame flick or an expired glance fails the corresponding check. An aborted in-lane correction earns no maneuver score. |

### Scoring assumptions and limits

At 60 Hz an observed success contributes `true` to its skill history and a failure contributes `false`. An unassessed opportunity contributes no entry. The review lists direct conflicts before camera, late-signal and wet-gap coaching. Coaching still counts toward practice retries. A clean drive means no findings were recorded. These thresholds model practice decisions and do not establish legal compliance.

- **Amber.** At the green-to-amber transition, compare front clearance with 0.75 seconds of travel plus braking distance `v² / (2a)`. The assumed deceleration is 3.6 m/s² dry and 2.8 m/s² wet. A vehicle already past the line gets no new signal decision. The model does not estimate the risk from a following vehicle.
- **Priority.** All nine marked stops use the mapped junction and the traffic system’s comparison of target speeds with and without the learner. The check samples approaching traffic above the model’s 1.2 m/s cutoff. Uncontrolled junction detection remains limited to perpendicular approaches.
- **Crossings.** Observe up to 45 m from the crossing center with at least 10 m of bumper clearance to establish a baseline. Use the initial speed or a higher speed held for half a second. Above 25 km/h at entry, require a reduction of at least 5 km/h unless speed fell below 2 m/s within 15 m of the edge. A short empty approach without a baseline stays unassessed. A half-second of pedestrian conflict requiring more than 4 m/s² to stop triggers a separate warning. Approaching walkers remain relevant across the road. Departing walkers need 1 m of lateral clearance beyond the vehicle’s half-width.
- **Adjacent lanes.** On the mapped multilane crossing, monitor live traffic in the other same-direction lane. Braking or losing 1 m/s within 25 m of the crossing calls for slowing. A vehicle at or below 0.15 m/s within 8 m calls for a stop. A learner stop is measured at or below 0.07 m/s within 10 m while the obligation is active. The simulator cannot determine the other driver’s exact motivation.
- **Following.** Above 3 m/s, count 60 samples under one second in a rolling 120-tick window behind the same vehicle. In rain, 120 consecutive ticks below 1.5 seconds trigger coaching if no short-gap warning has already occurred. A single episode receives one verdict.
- **Control timing.** Require the correct indicator for 12 ticks before detected onset. Require six consecutive ticks past 0.45 radians of camera yaw within four seconds of the check. Mirror use and eye movements cannot be inferred. The occupied-lane test projects the vehicle’s width and length onto the road’s lateral axis.

### Israeli rule references

The Ministry of Transport covers [stop signs and yielding under regulation 64(d)](https://www.gov.il/BlobFolder/policy/2020_tamrur_0/he/תקנות%20והנחיות%20להצבת%20תמרורים%202024.pdf#page=164) and [the safe-stopping exception for amber signal 705](https://www.gov.il/BlobFolder/policy/2020_tamrur_0/he/תקנות%20והנחיות%20להצבת%20תמרורים%202024.pdf#page=338). Government driving-instructor materials cover [slowing near crossings under regulation 52(6)](https://www.gov.il/BlobFolder/dynamiccollectorresultitem/drivingteacher-04-25-type2/he/final-exams_drivingteacher-04-25-type2-answers.pdf#page=12), [pedestrian priority and other lanes under regulation 67](https://www.gov.il/BlobFolder/dynamiccollectorresultitem/drivingteacher-12-24-type2/he/final-exams_drivingteacher-12-24-type2-answers.pdf#page=6) and [following distance under regulation 49](https://www.gov.il/BlobFolder/dynamiccollectorresultitem/drivingteacher-12-22-type1/he/final-exams_drivingteacher-12-22-type1-answers.pdf#page=1). The one-second minimum does not guarantee adequate stopping distance in all conditions.

## District starts

[Marina](harbor.png) · [Kiln Row](kilns.png) · [Cypress Drive](vineyard.png) · [Tower Square](skyline.png) · [Studio Mews](studios.png) · [Circular Park](green.png)

Run `npm run build` followed by `node tools/preview-districts.mjs` to capture these six views from the production launcher in Chrome. Set `CAPTURE_DIR` to keep a separate set of images. The preview uses seed 7 for consistent daylight and reports browser errors.

The navigation test samples every route from the six selectable starts and four random starting positions to each of the 18 destinations. Separate tests check that retry preserves the district and initial traffic, and that drivers signal before steering into turns.

## Street art

The [graffiti gallery](graffiti.png) shows one example for each of the 32 illustrated characters. Run `node tools/preview-graffiti.mjs` to regenerate it in Chrome, or set `ALL=1` to also render four sheets of captions. The mural test checks that every painted wall gets a distinct joke and that both Hebrew and English appear across the map.

## Street and suspension checks

[School gate and parked vehicles](school.jpg) · [Cedar Street at sunset](cedar.jpg)

The road model includes seven raised humps and twelve uneven utility repairs. The same locations and dimensions drive the rendered surfaces and the wheel contacts. Paint chips, fine cracks, wheel tracks and flush manhole covers are visual details. Tests cover front and rear axle response, settling after a hump, one-sided wheel contact, traffic slowing and accelerating again, and clearance around parked vehicles.

## Earlier five-minute neighborhood drive

A scripted Regular drive followed the right-hand lanes with the same steering, pedals, wipers and Jolt vehicle used by the browser. Seed 19 covered 1.91 km across 22 road segments in 18,000 simulation ticks. The driver stopped for a crossing and reached Olive Promenade, the Old Quarter and the market. The run emitted three arrival events and finished without a collision or traffic warning.

A real-time Chrome replay of the inputs reached tick 18,000 with the drive still running at 17 km/h as rain began on Ridge Bend. The denser market was also checked from the same recorded viewpoints. In a separate browser check, the sound control silenced the master output, restoring it on the next click, and pausing suspended the audio context.

The route encountered sunset, night, daylight, haze and the onset of rain. A separate Astra reviewer inspected rendered moments from the route and judged it engaging for five minutes. Its first review prompted the addition of a market block, shoppers and curbside vehicles. Its remaining realism suggestions concerned body language at crossings and greater variation in building setbacks. [Night on Olive Promenade](promenade-night.jpg) · [Approach to the Old Quarter market](old-quarter.jpg)

## Driving checks

The automated fixtures drive the same Jolt vehicle and simulation entry point used in the browser. On paired approaches, the initial conditions are identical and the driver's inputs change.

| Situation | Verified behavior |
| --- | --- |
| Pedestrian at the roundabout | Holding back gives the pedestrian time to cross. Driving through while denying passage emits a yield event tied to that crossing. |
| Traffic from the right | The approaching learner can stop, let the two priority vehicles pass, and clear the unsigned junction without a warning. Entering early produces a failure-to-yield event. |
| Left turn across traffic | Turning across an approaching car makes it slow and produces a yield warning. Waiting for that car to pass leaves a clear turn. |
| Rain and signals | Driving through the red signal triggers a warning. Braking before the line and proceeding on green lets the learner clear it. |
| Parallel parking | A sequence of reverse, steering, countersteering, and braking finishes aligned between both parked cars, without contact, and emits one parking confirmation. |
| Navigation | A seeded regular drive took a different exit at the roundabout, received new directions, and continued through the market junction to the school. Arrival was confirmed after roughly two minutes of simulated driving. |
| Retry and replay | Retrying a serious crash restores the original starting snapshot. Tick-indexed input produces the same trajectory and event sequence at 30, 60, and 120 Hz presentation schedules on this build. |
| Street obstacles | Slow approaches stop at a tree trunk, planter, building wall, parked car, shopfront, produce crate, café table and chair. The learner can reverse away from the tree. A faster tree impact ends the drive and retry restores the starting position. |
| Turn signals | The selected arrow flashes until the driver cancels it, selects the opposite side, or straightens the wheel after a turn in the indicated direction. Retry clears the signal. |

The priority logic for this fictional map uses the Israeli rules for an unsigned junction, a signed roundabout and a pedestrian visibly intending to cross. The tests include a circulating vehicle already slowing for a queue, which can produce different evidence from braking caused by the learner. [Unsigned junction guidance, regulation 64](https://www.gov.il/BlobFolder/policy/cyclists-and-pedestrians-right-way-regulations/he/%D7%94%D7%A1%D7%93%D7%A8%D7%AA%20%D7%96%D7%9B%D7%95%D7%AA%20%D7%A7%D7%93%D7%99%D7%9E%D7%94%20%D7%9C%D7%90%D7%95%D7%A4%D7%A0%D7%99%D7%99%D7%9D_%D7%A0%D7%99%D7%99%D7%A8%20%D7%A2%D7%91%D7%95%D7%93%D7%94%2011.25.pdf#page=4) · [Roundabout guidance](https://www.gov.il/he/pages/20180501_regulations_update) · [Pedestrian regulations](https://www.gov.il/ar/pages/pedestrians_legislation)

## Vehicle measurements

The player uses Jolt Physics 1.1.2 in single-threaded WebAssembly, with four cylinder-cast wheels, front-wheel drive and an assisted clutch. The compact profile has a 2.564 m wheelbase. The published 10.7 m turning circle provides a reference for this scale. The simulation's dimensions, grip, and powertrain tuning approximate a generic compact. [Manufacturer specifications](https://cdn.skoda-storyboard.com/2022/04/TD-2-FABIA-petrol-en.pdf)

The sustained-turn test starts on level dry ground away from curbs, with automatic transmission, 25% throttle and full steering input for 2.5 seconds. Starting at 40 km/h, peak body roll fell from 31.5° with two wheel contacts to 3.1° with four. The test checks both directions at 30, 40, 50 and 60 km/h. These are initial speeds, not constant speeds through the turn.

On dry pavement with automatic transmission, holding full throttle from rest reached 30 km/h in 2.98 s and 50 km/h in 5.32 s. Starting at 8 m/s and coasting, a 0.30 s right steering press changed heading by 4.0° at release and 6.7° after another 0.30 s. The cockpit wheel follows the simulated rack with one turn from center to full lock.

Distances below start on the first brake-command tick and end when speed falls below 0.05 m/s. These tests request full braking as with Space and use automatic transmission and level pavement. The S key increases requested brake pressure over 0.7 seconds. Driver reaction distance is additional.

| Starting speed | Dry stopping distance | Wet stopping distance |
| --- | ---: | ---: |
| 30 km/h | 4.49 m | 6.69 m |
| 50 km/h | 10.63 m | 16.13 m |

On a 5% grade with firm braking for five seconds, measured travel was 12.8 mm dry and 9.0 mm wet. At full steering lock and creep speed, the outer front wheel center traced an envelope of roughly 10.74 × 11.19 m to the left and 10.76 × 11.20 m to the right. The wheel-center measurement and manufacturer test convention may differ.

At 30 km/h, half wetness produced a 5.46 m stop. The simulator samples controls at 60 Hz and solves wheel contacts three times each tick. The suspension test starts in neutral at 6 m/s on School Street. The body rose 46 mm over the 83 mm hump and 7 mm over the offset repair in a separate pass.

On the previous build, after three warm-up sessions, twenty additional Jolt session lifecycles of 200 ticks each left available WASM memory unchanged at 122,285,128 bytes. The separate WASM asset has SHA-256 digest `13de99d6b111f8a9ed934d39bfa9093ea767e05a2cc1b30ff1025d5f175b5080`.

## Browser and rendering

Chrome browser checks launch all five drives in both transmissions in English and Hebrew. They exercise acceleration, manual gear selection, posted limits, keyboard glances while accelerating, turn signals, wipers, destination selection, minimap rendering, focus loss, pause, resume, collision, and retry. The cockpit captures show the [roundabout approach](roundabout.jpg) and a [wiper sweep approaching the paired traffic lights](rain.jpg).

The market junction has three inbound approaches. Driver-eye captures 16 metres before each stop line showed both heads on green. The far-side head remained visible with the front bumper at the line. On the wet west approach, both heads changed from red to green together. With the learner stopped, turning on the wipers cleared the view of the buildings between the posts. Turning them off let the water film build up over the same area again.

The release renderer is Three.js 0.182.0 with WebGL 2. A separate WebGPURenderer test on this machine exercised its native WebGPU and forced WebGL backends. Both rejected the GLSL sky and omitted the wet-road shader hook. An equal-quality WebGPU comparison would require porting those materials.

## Scope of the evidence

Traffic uses authored routes with reactive following and priority decisions. Contact tests use footprints for vehicles, pedestrians, buildings and street fixtures. A tree’s footprint covers its trunk and a signal’s footprint covers its post. Local instructor review, direct instrumented-car calibration, learner trials, and testing on other browser/GPU combinations remain open. The measurements here establish simulator behavior on the tested build. Real-road learning transfer has not been measured.

## Updated neighborhood benchmark

With the added buildings, parking, road relief and shadows, three 60-second rainy approaches averaged 60 FPS each in headless Chrome on the Apple M6 Metal renderer. All three completed 3,601 ticks with zero catch-up overruns. The 99th-percentile frame interval was 16.8 ms in each run at 1750 × 984 internal resolution. This benchmark measures the market approach and a wait at the signal. It does not cover a route across the whole neighborhood.

## First-release laptop benchmark

The measurements below were recorded on the original, smaller neighborhood.

Run `npm run build` and then `npm run bench`. The runner opens the production build on localhost with seed 19, warms up the renderer, and repeats the same rainy start three times. In each run the driver switches on the wipers, accelerates down the approach, then brakes before the signal. Two traffic cars and three pedestrians are active. The simulation and traffic continue for the full minute.

The reference laptop is a 32 GB Apple M6 MacBook Pro running macOS 27.2.1 on AC power with low-power mode off. Headless Chrome 158.0.8127.108 reported the Apple M6 Metal renderer through ANGLE. The browser output was 1920 × 1080 at device scale 1. The WebGL scene rendered internally at 1750 × 984. The center mirror updates every four frames at 320 pixels wide. Side mirrors update every six frames at 172 pixels wide, and wet reflections update every five frames.

| Run | Mean FPS | Median | 95th percentile | 99th percentile | Worst frame | Simulation ticks | Catch-up overruns | Wiper key to HUD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 60.0 | 16.7 ms | 16.8 ms | 16.8 ms | 16.8 ms | 3,601 | 0 | 12.2 ms |
| 2 | 60.0 | 16.7 ms | 16.8 ms | 16.8 ms | 16.8 ms | 3,601 | 0 | 19.2 ms |
| 3 | 60.0 | 16.7 ms | 16.7 ms | 16.8 ms | 33.4 ms | 3,601 | 0 | 3.0 ms |

All three runs met the target of at least 95% of frame intervals within 20 ms. The timing uses browser animation-frame callbacks. The wiper measurement runs from keydown to the first callback observing the changed dashboard indicator. Physical keyboard and display-panel latency are outside this measurement.
