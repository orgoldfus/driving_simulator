# Tel Aviv street references

The simulator draws its own geometry and textures. It does not load photography at runtime. Camera coordinates indicate where a photographer stood and can be several metres from the photographed subject. Some artwork and businesses will have changed since the photographs were taken.

| Location | Visual reference and modeling decisions |
| --- | --- |
| Dizengoff at Esther HaMalka | [Google Street View](https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=32.07914,34.77394&heading=170&pitch=0), July 2022 imagery. Neutral curb, bollards, outdoor seating and scooters. |
| Approach to Dizengoff Square | [Street View at the crossing](https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=32.0784944,34.7740936&heading=170&pitch=0). Both arrows face south before turning right. The simulation routes cars in the left lane and marks the adjacent lane in yellow. It does not enforce bus permissions. |
| North Dizengoff | [Painted shutter and terrace](https://commons.wikimedia.org/?curid=103793436). A new orange, green and ivory animal mural, ribbed shutter, pendant lamps and tables. |
| Dizengoff Square | [Cinema Hotel](https://commons.wikimedia.org/?curid=21664356). Blue backlit lettering. |
| Dov Hoz and Frug | [Railings](https://commons.wikimedia.org/?curid=44154397) and [three-language street signs](https://commons.wikimedia.org/?curid=82398534). Arabic appears where the street has a mapped Arabic name. |
| Frishman and Bograshov | [Bicycles](https://commons.wikimedia.org/?curid=65430280) and [street corner](https://commons.wikimedia.org/?curid=94918780). Short bollards, bicycle parking, contrasting curb paint. |
| Marmorek and HaArbaa | [Painted figures](https://commons.wikimedia.org/?curid=153083108) and [street art](https://commons.wikimedia.org/?curid=145600127). Original graphic panels on nearby buildings. |
| HaBima | [Theater facade](https://commons.wikimedia.org/?curid=28951272). Elevated lettering, pale walls, dark glazed entrance and projecting canopy. |
| Kaplan, Hillel HaZaken and Idelson | [Palm planting](https://commons.wikimedia.org/?curid=53427331), [ochre walls](https://commons.wikimedia.org/?curid=53351546) and [sand-colored balconies](https://commons.wikimedia.org/?curid=62689721). |

The map importer records Commons page IDs on the 21 art and sign placements in the `art` array. Open a reference by appending the numeric ID to `https://commons.wikimedia.org/?curid=`. Photos provide selected location details. Other streets use [OpenStreetMap](https://www.openstreetmap.org/copyright) geometry, mapped businesses and street furniture, with estimated window displays, vegetation and materials.

## Movement and verification

Cars follow 82 loops generated from the directed road graph. They change speed for turns, other cars, lights and pedestrian crossings. Pedestrian routes use 1,830 sidewalk sections clipped against road surfaces, buildings and low scenery. The density is higher along selected shopping corridors. These are synthetic flows. The model has no live traffic data, local survey counts, full transit schedules or comprehensive conflict resolution at complex junctions.

Run `node tools/check-tel-aviv.mjs` to drive the starting block. Run `node tools/preview-tel-aviv.mjs` to check additional camera positions. The second script uses a test-only spawn override and writes previews to the temporary directory or `CAPTURE_DIR`.

![Dizengoff Square](verification/dizengoff-square.jpg)

![Esther HaMalka parking](verification/esther-hamalka.jpg)

![North Dizengoff shutter](verification/dizengoff-shutter.jpg)

## Street-by-street survey

The [checkpoint register](street-survey.html) links to one sample for each of 261 street labels and 27 unnamed road sections. The labels include two spellings of King George. Of those 261, 245 matched a named street or square and one used the adjoining seafront promenade for coastal details. Fifteen were inconclusive. One unnamed section used the Herbert Samuel quay view. The register marks the other unnamed sections as unverified. The additional [Frishman view from Reines](https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=32.07969,34.77512&heading=90&pitch=0) informed the clinic, café terrace and short metal posts.

Each [survey entry](../src/content/street-details.json) starts with the displayed number or location followed by visual cues. A leading tilde marks a mismatch or uncertain location. Unverified streets use mapped features and estimates by road type. The notes guide recurring details such as garden boundaries, bin colors, balcony screens, planting, shop bays and sidewalk furniture. They do not establish the location of every object or the current tenant. Street View dates vary. The game includes original artwork and geometry only.

After a map refresh, rerun [street-fronts.py](../tools/street-fronts.py) with Shapely 2 to match outward-facing walls, measure clearance and find gaps between opposite carriageways. The generated layout references the imported building, road and tree indices. Recheck the samples before updating the register with `node tools/street-survey.mjs`, especially unnamed sections whose indices may change.

[HaYarkon 179](https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=32.086794,34.770815&heading=29&pitch=0) has a dedicated asymmetric parking layout. The simulation places 41 cars in estimated positions and shifts both pedestrian paths behind the bays. See the cockpit previews for [HaYarkon](verification/hayarkon.jpg), [Frishman](verification/frishman.jpg) and [Chen Boulevard](verification/chen.jpg).

## Placement checks

The [clearance checker](../tools/check-city-clearance.py) measures object footprints against all 711 road sections. For example, the old bench at (-92, 278) was inside the lane on [Pinsker](verification/pinsker.jpg). The checker omitted it because the nearby pavement lacked space. Across the map, 89 benches moved and 16 were omitted. The simulation skips pedestrian queues at 49 of the 480 raw crossing entries where it could not fit a waiting area on both sides. Several entries can describe one physical crossing. Crosswalk paint stays visible. All traffic lights keep their own poles and signal heads.
