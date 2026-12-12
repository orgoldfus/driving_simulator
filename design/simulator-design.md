# Driving simulator for learners in Israel

Technical design and implementation plan

**Review draft.** Build a browser simulator in which a learner can judge a gap, reverse toward a curb, or stop for a pedestrian using what they see and hear from the driver’s seat. Start with one playable junction. Expand the neighborhood after the car, traffic, sight lines, and frame times pass the checks below.

**Recommended foundation.** Use TypeScript, Three.js, and a single-threaded WebAssembly build of Jolt Physics. Give the simulation one clock, the neighborhood one lane network, and each physical vehicle one owner. Keep the browser UI and renderer outside the simulation. The engine choice, calibration tolerances, and performance budgets below are proposals. The workspace contained no simulator code when this design was written. All checks below describe future implementation work.

![Approved concept of the learner stopped at a rainy roundabout with a pedestrian at the crossing](visual-reference.png)

The approved image sets the art direction and framing. The first laptop benchmark will establish how much of that detail we can sustain in motion.

### Release contract

| Area | Agreed behavior |
| --- | --- |
| World | One fixed fictional Israeli neighborhood, right-hand traffic, realistic signs and markings, cars on the roads and pedestrians at marked crossings. |
| Vehicle | Driver’s-seat view, keyboard and mouse. Choose automatic or manual. The manual driver selects each gear and the simulator operates the clutch. |
| Practice | Select parallel parking, a busy roundabout, an intersection without traffic lights, or a dedicated rain drive. Each starts on the approach to the situation. |
| Regular drive | Vary starting point, traffic, and weather. Explore freely or choose a destination. A missed turn updates directions. |
| Consequences | Minor contact allows the drive to continue. A serious crash ends it and offers a retry or fresh drive. Briefly indicate running a red light, missing a stop, exceeding the posted limit, and failing to yield. Coaching, scoring, and session reviews are outside this release. |
| Interface and hardware | Hebrew and English, including directions, violations, and crash messages. Target a recent laptop with integrated graphics. Test optional WebGPU at equal quality against WebGL 2. |

## 1. What existing simulators tell us

| Evidence inspected | Consequence for this design |
| --- | --- |
| Jolt’s actual browser vehicle example creates a chassis, wheel contacts, suspension and a drivetrain. It uses a 1,500 kg, 500 N·m example vehicle and four-wheel drive. | Reuse the vehicle machinery and supply our own front-wheel-drive compact profile. The demo establishes browser integration. Its tuning and frame rate tell us little about a learner’s car in our neighborhood. [Browser example source](https://github.com/jrouwe/JoltPhysics.js/blob/main/Examples/vehicle_wheeled.html) · [JS bindings](https://github.com/jrouwe/JoltPhysics.js/blob/main/JoltJS.idl) |
| CARLA stages traffic decisions against common state before applying commands. Its 0.9.15 unsignalized-junction code includes an arrival queue. SUMO represents the path through the middle of an intersection explicitly. | Take a consistent snapshot for NPC decisions and give each legal movement a path through the junction. Encode the priority for the actual Israeli approach. Arrival order alone would produce the wrong decision at some junctions. [CARLA architecture](https://carla.readthedocs.io/en/latest/adv_traffic_manager/) · [CARLA junction source](https://github.com/carla-simulator/carla/blob/0.9.15/LibCarla/source/carla/trafficmanager/TrafficLightStage.cpp#L93-L115) · [SUMO intersections](https://sumo.dlr.de/docs/Simulation/Intersections.html) |
| ASAM OpenDRIVE describes static roads, geometry, and lane connections. OpenSCENARIO describes actors and events over time. | Keep one compact neighborhood file and separate scenario definitions that reference it. A custom, validated local format is sufficient for this release. [OpenDRIVE](https://www.asam.net/standards/detail/opendrive/) · [OpenSCENARIO](https://www.asam.net/standards/detail/openscenario-xml/) |
| Field of view affects perceived speed and lane position. Engine sound can influence speed judgments. A systematic review found limited evidence for transfer of novice simulator training to real roads. | Calibrate the cockpit on the target screen, drive the sound from the powertrain, and check maneuvers with local drivers. Distinguish vehicle accuracy, perceived realism, and evidence of learning transfer when reporting results. [Field-of-view study](https://doi.org/10.1016/j.procs.2020.03.005) · [Engine sound review](https://pmc.ncbi.nlm.nih.gov/articles/PMC11446104/) · [Novice-driver review](https://pubmed.ncbi.nlm.nih.gov/39998522/) |

## 2. Runtime and code ownership

The first implementation can be a static browser app built with Vite. Run physics and traffic on the main thread initially. This keeps the first replay and performance traces easy to inspect. Move simulation to a dedicated worker only if profiling shows main-thread contention after reducing draw and allocation costs. The same command and snapshot boundaries can cross that worker boundary later. Drives run locally and require no per-frame server calls.

| Proposed location | Owns | Contract with the rest of the app |
| --- | --- | --- |
| `src/app/` and `src/input/` | Session selection, focus, keyboard and mouse binding, conversion to normalized driver controls | Send input commands tagged with a tick. Menus never move a body. |
| `src/sim/session.ts` and `clock.ts` | Lifecycle, fixed steps, seed streams, reset, replay and sequencing | One writer advances simulation time. Publish previous and current snapshots plus discrete events. |
| `src/content/` and `src/roads/` | Road definitions, vehicle profiles, scenarios, validator, spatial index, lane routing | Compile authored geometry once. Queries return stable lane, movement, surface and regulation IDs. |
| `src/sim/vehicle/` | Jolt adapter, chassis, wheel contacts, transmission, surface grip, contact samples | Accept controls. Publish pose, wheel state, speed, gear, RPM and contacts in common units. |
| `src/sim/traffic/` and `rules/` | NPC decisions, pedestrian intent, signals, priority and violation episodes | Traffic emits driving intentions and reasons for slowing. Rules read observed transitions and emit evidence. |
| `src/view/`, `src/audio/`, `src/ui/` | Three.js scene, cameras and mirrors, Web Audio, Hebrew and English UI | Read snapshots and events. Physical gear, light color and speed have one source throughout the cockpit. |
| `tests/fixtures/` and `tools/bench/` | Seeded maneuvers, road validation, replay traces and production-browser benchmarks | Exercise the same simulation entry point as a normal drive. Keep diagnostics outside the learner UI. |

A single tick carries information in this order. Traffic observations and rule evidence refer to the same actors and lane IDs throughout.

```text
Keyboard / mouse ──► tick input ────┐
                                  ├──► vehicle controls ──► Jolt step ──► poses + contacts
Roads + prior poses ──► NPC plans ─┘                                          │
Signal phases + priority + previous poses ───────────────────────────────────┤
                                                                            ▼
                                                               rule and crash events
                                                                            │
                                    cockpit / mirrors ◄── snapshots          └──► UI / audio
```

**Minimum contracts.** These TypeScript sketches show ownership and units. Referenced domain types stand for the records described in the following sections.

```ts
type DriverInput = Readonly<{
  tick: number
  steer: number                 // -1 left to +1 right
  throttle: number              // 0 to 1
  brake: number                 // 0 to 1
  actions: readonly DriverAction[] // ordered edges: shift, select reverse, wipers
}>

interface Simulation {
  start(spec: SessionSpec): void
  step(input: DriverInput): TickResult
  dispose(): void
}

interface TickResult {
  tick: number
  snapshot: Readonly<WorldSnapshot>
  events: readonly DriveEvent[]
}
```

`SessionSpec` identifies the build, map, vehicle profile, mode, seed, spawn and weather. A snapshot carries stable actor IDs, poses, velocities, vehicle instruments, visible signals and pedestrian animation states. An event has a session ID, tick, event ID, type, relevant actors and road feature. Localized words, Three.js objects and raw WASM handles stay outside these contracts. In production, reuse buffers with explicit ownership for the two published snapshots.

### Fixed time and one complete tick

Start with a **60 Hz simulation**. Use meters, seconds, kilograms and radians internally. Convert to km/h at the display and rule boundaries. Define vehicle-local forward, up and right once at the physics/view boundary and test forward motion, left steering, and reverse. Store a monotonic tick counter. A renderer frame can consume zero or several fixed steps. Interpolate positions and orientations for display. Apply gear, warnings and signal changes as discrete transitions using their tick times. [Fixed-step accumulator and interpolation](https://gafferongames.com/post/fix_your_timestep/) · [CARLA time steps and replay](https://carla.readthedocs.io/en/latest/adv_synchrony_timestep/)

1. Map timestamped input edges to the next eligible simulation tick. Consume each once. Sample held targets, advance control filters, and set the signal phases effective for this tick.
2. Read the same starting state for all agents. On decision ticks, compute intent for every NPC, then commit commands together. Start continuous following decisions at 20 Hz and hold commands between updates. Check imminent contacts every physics tick.
3. Apply player and NPC commands, surface properties and the assisted clutch. Advance Jolt by the fixed interval, with smaller internal collision steps only if the curb or contact fixtures require them.
4. Use old and new poses to determine which directed lines or conflict areas were crossed. Combine that evidence with the effective signal and priority states. Classify impacts using pre-impact velocities and contact results.
5. Commit events, actuator states, instrument readings and actor poses. Give rendering the previous and current snapshots and their interpolation fraction. Audio/UI consume each event once.

Cap catch-up work per display frame, initially at four fixed steps. Brief frame stalls may leave the simulation temporarily behind. On an extended stall, pause and rebase the wall clock on resume. Record overruns in benchmarks. Never integrate a one-second step to catch up. On tab hiding or lost focus, pause safely, clear held input and require an explicit resume. Test while accelerating and while a gear key is held. [Browser frame scheduling](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)

## 3. Making the car feel like one compact car

**Choose and pin one physics engine.** Start with JoltPhysics.js using the separate WASM asset, a rigid chassis, four suspension contacts, front-wheel drive, and a cylinder wheel cast for the learner car. Curb edges are important in the parking exercise. Test these contacts before committing to neighborhood assets. Rapier’s raycast vehicle is a viable fallback if the Jolt spike fails the browser budget or integration tests, but would need additional powertrain code. Benchmark one engine first. Freeze its package version, WASM digest, profile version and asset versions alongside the replay fixtures. [Jolt packaging and memory ownership](https://github.com/jrouwe/JoltPhysics.js) · [Jolt vehicle controller](https://jrouwe.github.io/JoltPhysics/class_wheeled_vehicle_controller.html) · [Rapier vehicle API](https://rapier.rs/javascript3d/classes/DynamicRayCastVehicleController.html)

**Binding boundary.** The adapter owns the chassis body, `VehicleConstraint`, wheel collision tester and `VehicleConstraintStepListener`. Register the constraint and listener once, set the controller’s `SetDriverInput` before each step, and read back the body pose and engine/transmission state after it. The JS binding exposes `GetTransmission().Set(gear, clutchFriction)` for the manual path. Test the sign convention for reverse and map it inside this adapter. Retain owned handles for orderly removal on retry. [Jolt browser setup](https://github.com/jrouwe/JoltPhysics.js/blob/main/Examples/vehicle_wheeled.html) · [Jolt JS interface](https://github.com/jrouwe/JoltPhysics.js/blob/main/JoltJS.idl)

**Calibrate against a real compact.** A useful engineering reference is the front-wheel-drive 2022 Škoda Fabia 1.0 TSI 81 kW. Its specifications cover manual and automatic versions, a 2.564 m wheelbase, a 10.7 m turning-circle diameter and published gear ratios. Keep the visual car generic. Store sourced dimensions, wheel radius, mass and effective gear ratios separately from estimated values, such as center-of-mass height, tire curves and damping. Record the source, trim, units, test conditions and tolerance of each measurement. Gear-dependent final drives need their effective ratios preserved. [Manufacturer specifications](https://cdn.skoda-storyboard.com/2022/04/TD-2-FABIA-petrol-en.pdf)

**Controls.** Convert digital steering and pedals to bounded continuous commands at the fixed tick rate. Tune steering rise, release and reversal separately. Allow full lock at parking speed and limit the rate of steering change at higher speed. Give braking a prompt onset and predictable release. Mouse-look moves the driver’s head independently of steering and can recenter. Capture gear, wiper and direction selections on key transitions, ignore OS key repeat, and test on Hebrew and English keyboard layouts. Expose filter constants in the vehicle/input profile so usability tuning does not change tire grip. [CARLA keyboard control implementation](https://github.com/carla-simulator/carla/blob/0.9.16/PythonAPI/examples/manual_control.py#L550-L586)

**Powertrain.** Couple engine torque, selected gear, effective final drive, wheel speed and clutch engagement. Use Jolt’s automatic shift logic or a tuned shift map with hysteresis for automatic mode. Model gentle creep in Drive and Reverse and a brake-held standstill. For manual selection, disengage the simulated clutch, engage the requested gear, and ramp clutch engagement back in. Refuse an unsafe forward/reverse transition while rolling in the opposite direction. The tachometer, engine sound and wheel torque must all respond to the same shift. The compact model approximates the automatic’s shift behavior without reproducing its complete dual-clutch mechanism. [Jolt transmission API](https://jrouwe.github.io/JoltPhysics/class_vehicle_transmission.html)

**Tires, suspension and rain.** Tune dry handling first. Use one road-surface descriptor for tire grip, audio and wet visual state. Apply the grip curve at the wheel contact so braking and cornering share available traction. A damp road can still allow gentle braking without sliding. Match dry and wet traces under comparable firm braking, then test braking while turning. Let the chassis response supply body pitch and roll. Tune standstill, low-speed reversing, and transitions over curbs explicitly. Subtle errors there dominate the parking experience. [PhysX vehicle dynamics reference](https://nvidia-omniverse.github.io/PhysX/physx/5.6.1/docs/Vehicles.html) · [Instrumented braking study](https://www.mdpi.com/2076-3417/14/13/5404)

| Vehicle fixture | Proposed acceptance evidence |
| --- | --- |
| Full-lock circles and reverse parking | Measure the outer tire path and body swept envelope separately. Establish the manufacturer’s measurement convention before comparing the 10.7 m diameter. Aim within 5% on the equivalent measure. The body, curb, mirrors and wheels agree on the same physical gap. |
| Coasting, creeping and holding | Release throttle at urban speed and record deceleration. From rest, test creep in both directions and brake-hold on a defined grade. Proposed numerical check on a 5% grade is under 0.1 m of travel during five seconds of firm brake hold. |
| Braking | Capture brake command, speed, contact surface and distance from **brake application** to rest at 30 and 50 km/h. Run dry and wet with the same car, start speed and command. Compare with traceable reference data under comparable conditions. A different vehicle’s published trace is a plausibility check. |
| Shifts | At matched road speed, a manual upshift lowers RPM and changes acceleration. Check steady engaged RPM against wheel speed and the effective ratio. In automatic mode, accelerating and coasting around a shift point should not cause rapid gear hunting. |
| Replay | Replay the same recorded tick inputs under 30, 60 and 120 Hz presentation schedules. Require the same violation/crash sequence and proposed stop-position difference at most 0.10 m on the same build. Cross-browser comparisons use documented tolerances. |

## 4. One road model for art, traffic and law

Author the neighborhood in meters, with stable IDs and a small versioned schema. A build step produces renderable road surfaces, simple collision shapes, routing adjacency, directional stop-line segments, conflict polygons and a spatial index. Place the sign mesh, the applicable rule, and its QA marker from the same record. Artist-authored buildings and parked cars can occlude a sight line, so include their relevant collision and visibility proxies.

| Record | Required fields and use |
| --- | --- |
| Lane | ID, directed centerline samples with elevation, width, surface, speed-limit intervals, allowed successors and parking/spawn anchors. Store enough samples for length, tangent and position along lane. |
| Movement | ID, entry and exit lane, a continuous curve through the junction, allowed turn, stop line if applicable, governing signal or priority sign, conflicting movements and priority relationships. A roundabout has entry, circulating and exit movements. |
| Crossing | Polygon, curb waiting points, walk paths, approach lanes and any signal group. Pedestrians and the yield detector resolve the same crossing ID. |
| Controller | Signal groups and nonconflicting phases with tick durations, or signed/unsigned priority relationships for the authored geometry. Validate opposing protected phases before loading. |
| Scenario | Map/version, applicable spawn, transmission choice, actor plans or deterministic generators, initial signal states, weather/surface state and retry seed. A regular session samples these inputs using the same schema. |

For example, the busy roundabout preset can refer to `rb01.south.entry` as the learner movement, `rb01.ring.west` as circulating traffic’s path, and `rb01.south.crossing` as the pedestrian crossing. The entry movement references its yield sign and conflict zone. The renderer places that sign from its road anchor. The traffic controller and rule detector query that anchor by ID. Moving the crossing in the authoring data should move its paint, waiting points and test geometry together.

The content validator rejects dangling lane IDs, crossings with no pedestrian access, stop lines outside their approach, simultaneous conflicting protected movements, blocked spawns and unreachable destinations. Inspect an overhead overlay of the compiled paths and markings in a development view. Use A* on directed legal movements for optional directions. Re-evaluate the current route when the driver commits to a different outgoing lane. Lane matching uses heading, direction, connectivity and distance so a parallel side street does not steal the current speed limit. [ASAM road description](https://www.asam.net/standards/detail/opendrive/) · [Lanelet2 regulatory elements](https://github.com/fzi-forschungszentrum-informatik/Lanelet2/blob/master/lanelet2_core/doc/RegulatoryElementTagging.md)

### Traffic that reacts to the learner

Start with a small, measured number of active cars. Reuse the calibrated vehicle/actuator path for nearby interactive cars. Their controller chooses steering, throttle and braking. On a modest neighborhood the first implementation can cap the active population and reuse parked-car art for background density. Place new moving cars at clear boundary spawns outside the player’s and mirrors’ views. Check CPU and wheel-cast costs before adding a cheaper distant movement model.

Give each moving car a route, a look-ahead point on its lane curve, and a longitudinal controller. Pick a target speed from the road limit, curvature, the leader’s gap and closing speed, stop lines, occupied crossings, and the predicted time that conflicting paths will overlap. For following, start with a headway model with a standstill gap, desired time gap and bounded comfortable/emergency deceleration. The steering controller tracks the look-ahead point and actual heading. Bound acceleration changes to avoid a procession of jerky point masses. Retain the actor or road feature responsible for each limiting constraint. Tune following headway independently of the AI decision interval. [SUMO following models](https://sumo.dlr.de/docs/Car-Following-Models/index.html) · [CARLA traffic stages](https://carla.readthedocs.io/en/latest/adv_traffic_manager/#stages-of-the-control-loop)

For an unsignalized junction, evaluate the legal movements and their priority. Check an unsigned approach with traffic from the learner’s right, a left turn across opposing traffic, and a signed roundabout with circulating traffic. Keep vehicles out of an intersection with a blocked exit. Release the waiting vehicle when a usable gap opens. Test two simultaneous arrivals, long queues, occluded approaches and a learner who stops unexpectedly. A reproducible seed can vary desired speed and accepted gaps within tested bounds. [Israeli instructor rubric, rule 64](https://www.gov.il/BlobFolder/dynamiccollectorresultitem/drivingteacher-09-24-type2/he/final-exams_drivingteacher-09-24-type2-answers.pdf#page=10) · [Roundabout priority guidance](https://www.gov.il/he/pages/20180501_regulations_update)

A pedestrian follows `walkingAlong → approachingCurb → waitingToCross → crossing → clear`. Make intention visible through path, body orientation and pauses. A waiting pedestrian can cause a yield obligation before stepping off the curb. A passerby on a parallel sidewalk should continue past the crossing naturally. Include a second-lane case where a stopped vehicle obscures a crossing. Advance signals, pedestrian intent and approach state on the simulation clock. [Israeli instructor rubric, rule 67](https://www.gov.il/BlobFolder/dynamiccollectorresultitem/drivingteacher-12-24-type2/he/final-exams_drivingteacher-12-24-type2-answers.pdf#page=6)

### Rule evidence and collision outcomes

At 50 km/h the car travels about 23 cm in one 60 Hz tick. A point-in-zone test can miss a thin stop line entirely. Sweep the vehicle footprint, and use crossing direction to distinguish entering from backing away.

Keep the four rules independent. Each detector consumes the previous/current world state and emits a typed event with the learner, controlling feature, tick and supporting values. A per-approach or per-episode latch shows one short indicator. Rearm after leaving the approach or returning below the limit with a small numerical hysteresis. Keep numerical tolerances separate from the legal definition. Check the four features against current Israeli source material when authoring the release map. [Ministry of Transport sign catalogue](https://www.gov.il/he/pages/tamrurim_7924_01_18)

| Detector | Trigger to implement | Paired regression |
| --- | --- | --- |
| Red light | Sweep the front of the vehicle across the directed stop line. Resolve the signal governing its movement at the crossing tick and fraction. Include red-plus-amber in the stop state for the authored signals. | Entry on permitted green followed by red while clearing produces no red-light warning. A different lane’s red arrow does not govern the learner. Exercise the boundary tick. |
| Missed stop | On a marked stop approach, latch a near-zero-speed observation in the appropriate stopping area before the line. Crossing the line without it emits the event. | A full stop before the line passes. A stop farther back in a queue does not discharge the obligation when rolling through the line. Numerical noise suppression adds no mandatory legal dwell time. |
| Posted limit | Resolve the effective limit for this direction and position along the lane. Start an episode when the simulated speed exceeds it. | A side street’s lower limit, or a sign facing the other direction, leaves the current limit alone. Sustained excess triggers one indication. |
| Failure to yield | Determine who has priority, whether paths conflict in time and space, and whether the learner interfered. For a moving car, compare its limiting constraint with and without the learner in the **same snapshot**. For a pedestrian, also consider visible intent to cross and whether the learner denied passage. | Test a circulating car forced to brake versus one already braking for a queue. Test a pedestrian clearly waiting to cross versus one walking past. A near miss by itself cannot establish legal priority. |

**A trace from the rainy roundabout.** A pedestrian reaches the curb, faces the markings and waits. The learner stops before the crossing, so the pedestrian crosses and the drive continues. Replay the same setup and drive through. If the learner’s passage keeps that pedestrian from entering, the evidence names the crossing, the actor and its visible intent. Replay with the pedestrian walking along the sidewalk and the detector stays quiet. A parked van blocking the approach view is a separate test. The learner sees only the brief localized event. Debug traces let developers explain false positives without introducing coaching.

**Crash classification.** Generate contact episodes from physical contact points. Compare the pre-impact relative velocity at each contact projected on its normal, including rotational velocity. Use impulse or change in chassis speed where the chosen binding exposes reliable measurements. Group repeated manifold points and consecutive contact ticks into one episode. Low-speed scraping along a curb can produce a bump sound and let the learner steer away. A much larger direct impact ends the drive once. Tune the threshold against named fixtures for a scrape, a bumper touch, a side swipe and a substantial frontal impact. Check a grazing pass by a pedestrian separately from confirmed body contact. Contact with a rule trigger volume alone must never end a drive. A serious crash owns the terminal UI even if a rule event occurs on the same tick.

## 5. Cockpit, rendering, weather and sound

Set the camera at an authored left-seat eye point in the chassis coordinate system. Use the target screen dimensions, aspect ratio, viewing distance and road cues when tuning vertical field of view. Let the learner look toward each mirror and across the junction while steering. Keep head motion small and driven by chassis movement. A following car visible in the left mirror, a curb visible while reversing, and a pedestrian emerging beside a parked car are stronger camera tests than matching a still image pixel for pixel. [Three.js camera convention](https://threejs.org/docs/pages/PerspectiveCamera.html) · [Field-of-view study](https://doi.org/10.1016/j.procs.2020.03.005)

Render each visible mirror into a small reusable render target using its physical orientation and eye position. Exclude the mirror surfaces from these passes to prevent recursion. Test handedness with an identifiable car offset to the left rear, then move the eye and reverse past a curb. Start with lower resolution and staggered mirror updates. Measure update interval and maximum age of the displayed traffic, especially while reversing. Keep visibility and timely movement ahead of building detail when reducing GPU load. [Three.js render targets](https://threejs.org/docs/pages/RenderTarget.html)

Use the approved art reference to build a modular kit of apartment façades, balconies, vegetation, curbs, markings and parked vehicles. Keep traffic-critical signs and lights readable along their approach. Use glTF assets with defined physical scale, simple collision proxies, repeated geometry via instancing, and simpler distant meshes. Use a low-cost wet-road material, sparse rain and a windshield wetness mask cleared by the simulated wiper sweep. Measure wet pavement, windshield, each mirror and shadows separately. [Three.js instancing](https://threejs.org/docs/pages/InstancedMesh.html)

Use one Three.js rendering path with node materials compatible with the WebGPU renderer and its WebGL 2 backend. Compare default WebGPU against forced WebGL 2 on the same scene and quality settings. The Three.js guide lists limitations for classic custom shaders and postprocessing and notes performance depends on the scene. Test these materials and mirror targets early. If the proposed path misses a required visual or performance check, evaluate the maintained WebGL renderer on the same fixture before building more effects. [Three.js renderer guide](https://threejs.org/manual/pages/webgpurenderer)

Web Audio mixes engine sound from RPM and load, road/tire sound from speed and surface, and wiper or contact sounds from physical events. Start audio from the learner’s start action and suspend on pause. Verify that lifting the throttle changes engine load, that a manual upshift drops pitch at similar road speed, and that rain does not mask useful cues. Localize control labels, directions, violations and crash messages by event keys. Set page direction per locale, reserve space for Hebrew and English, and keep vehicle geometry, map orientation and turn arrows tied to the road.

## 6. Sessions, tests and delivery

`Loading → Ready → Driving → Paused / Crashed / Ended`. A scenario retry constructs a fresh session from its original specification. Regular driving draws a new seed and start. Use separate random streams for traffic, pedestrians and decorative variation. Save build/content IDs, engine version, initial conditions and tick-indexed commands for QA. Playback feeds the commands through the normal simulation entry point. AI responds anew when a learner takes a different action. Start by promising repeatability on the pinned build and hardware profile. Compare other browsers using event and trajectory tolerances.

At shutdown, clear input queues, rule latches, interpolated poses, timers, agent plans, pooled audio voices and event subscribers. Remove physics constraints/listeners before destroying their bodies. Release owned WASM resources according to the binding’s ownership rules and dispose per-session Three.js resources. Shared preloaded assets belong to the app. A late asset load tagged with an old session ID cannot modify a new drive. Exercise crash → retry, pause → resume, and twenty successive restarts while tracking object counts and memory after warm-up. [Jolt JS memory management](https://github.com/jrouwe/JoltPhysics.js#memory-management)

### Implementation sequence and acceptance gates

| Order and dependency | Deliverable | Evidence before expanding |
| --- | --- | --- |
| **1. A drivable curb-to-crossing route** | Pin TypeScript/Three.js/Jolt, load one WASM build and one car profile. Build the fixed clock, input adapter, lane fixture, cockpit, working rear mirror, one vehicle and one pedestrian. Initialize both locales. | Pull away, turn, see the following car, stop for the pedestrian and continue. Replay the same inputs at three render schedules. Run a small copy of the rainy reference with mirrors early, record baseline CPU/GPU cost, and resolve vehicle-engine or renderer blockers before making neighborhood art. |
| **2. Vehicle behavior and impacts** | Complete front-drive tuning, automatic and assisted manual, reverse, side mirrors, sounds, wheel/surface interaction, and the crash lifecycle. | Run the turning, grade, shift, curb and brake fixtures in section 3. Compare measured traces and record calibration gaps. Minor contact preserves control. A serious crash ends exactly once and retry restores both the world and the HUD. |
| **3. One working network and its traffic** | Compile the road and rule records. Add NPC following and junction decisions, pedestrian intent, signals and the four violation detectors. Use typed evidence to diagnose each event. | Run every positive/negative rule pair above, plus signed and unsigned approaches, mirrored scenes, blocked exits, a late signal change and an occluded crossing. Review the authored approaches against Israeli sources and with a local instructor where available. Record unresolved cases explicitly. |
| **4. Four practice starts** | Author parallel parking with two bounding cars, busy roundabout with usable gaps, unsignalized intersection with restricted sight lines, and a wet drive with traffic, wipers and calibrated grip. | Launch every scenario from the normal menu in both transmissions. Park in reverse using mirrors, accept a real gap, yield at the intersection and stop on a wet surface. Retry restores spawns, light phase, grip, AI intent and event state. |
| **5. Regular driving and both languages** | Link the entire neighborhood, seeded traffic/weather/start selection, optional destinations, legal rerouting, locale-aware UI and reset paths. | Drive freely, choose a destination, take a different legal turn and finish the rerouted trip. Confirm the same junction behaves consistently in a scenario and in a regular drive. Run both languages through scenario selection, each violation, directions and crash/retry. |
| **6. Reference-laptop release check** | Tune presentation quality on a named integrated-GPU laptop in a production build. Retain reference captures, traces, test versions and measured settings. | Pass the performance protocol below; compare the moving view against the approved reference. Repeat an extended drive, repeated restarts, focus loss and resume. Record support by tested browser/backend, outstanding calibration differences, and any visual compromise. |

### How to judge the result

**Performance.** Record CPU/GPU, OS, browser, refresh rate, power mode, backend, versions, output and internal render resolution, active traffic, mirror sizes/cadence and quality settings. On a 60 Hz display run the same seeded one-minute rainy approach three times after warm-up, with mirrors, cars, a crossing pedestrian and wipers active. The proposed target is 60 FPS at 1920 × 1080 output with at least 95% of frame intervals at or below 20 ms in **each** run. Also record the median, 99th percentile, worst hitch, simulation backlog and input-to-visible response. A passing percentile must not hide time skipped by the simulation.

**Diagnose a miss.** Time input, AI, physics and rendering submission separately; use GPU timings when supported. Replay once with each mirror pass, shadows, rain material and traffic-detail tier isolated. If GPU-bound, reduce distant draw calls, shadows, mirror resolution or wet reflections and repeat the visibility checks. If CPU-bound, profile vehicle queries and agent decisions first. A lower render scale cannot fix a slow physics tick. On each candidate setting inspect readable signal colors during a wiper sweep, a following car’s position in the mirror, and the pedestrian’s intention at the curb. Choose WebGPU when its gain repeats at equivalent quality.

**Behavior and usability.** Headless tests establish distances, temporal invariants, priorities and replay behavior. Browser tests establish controls, mirrors, localization, audio and reset behavior. For a small formative review, ask an Israeli driving instructor and representative learners to drive the same approach, park, and use both transmissions. Observe where they misjudge distance, overcorrect with keys, miss a visible cue or disagree with a warning. Categorize the issue as dynamics, controls, camera, road content, or rule logic and replay the event. Keep these notes in development QA. Evidence of transfer to real roads would require a separate study. [Review of novice-driver simulator studies](https://pubmed.ncbi.nlm.nih.gov/39998522/)

**Decisions to validate during implementation.** Name the reference laptop and document its browser before the first benchmark. Confirm that Jolt meets the low-speed fixtures, identify the source and measurement method for each calibration target, tune contact thresholds, and verify authored Israeli junctions and Hebrew strings. If reference braking data or instructor review is unavailable, report what was compared and leave the corresponding claim unverified. The project can proceed from the first route with those uncertainties visible.
