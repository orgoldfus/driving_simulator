"""Check or rebuild offline fixture positions. Run with Shapely 2 from the repo root."""
import json
import subprocess
import sys
from collections import Counter, defaultdict
from math import cos, sin, hypot, floor
from pathlib import Path

from shapely import LineString, Point, Polygon, STRtree

root = Path('src/content')
city = json.loads((root/'tel-aviv.json').read_text())
rebuild = '--write' in sys.argv
args = ['node', '--import', 'tsx', 'tools/inspect-city.mjs']
scene = json.loads(subprocess.check_output(args if rebuild else args + ['--verify']))


def rectangle(x, z, a, w, d):
    u, v = cos(a)/2, sin(a)/2
    return Polygon([(x+s*u-t*v, z+s*v+t*u) for s,t in
                    [(-w,-d), (w,-d), (w,d), (-w,d)]])


roads = STRtree([LineString(r['p']).buffer(r['w']/2) for r in city['roads']])
blocks = STRtree([Polygon(b['p']).buffer(0) for b in city['blocks']])
walks = STRtree([LineString(p) for p in scene['walks']])
crossings = STRtree([rectangle(x,z,a,city['roads'][k]['w']+4.9,3.7)
                     for k,x,z,a in scene['crossings']])
cars = STRtree([rectangle(x,z,a,1.86,4.5) for x,z,a in scene['parked']])
fixed = STRtree([Point(x,z).buffer(w/2) if shape=='CylinderGeometry' else rectangle(x,z,a,w,d)
                 for x,z,a,w,d,shape,_ in scene['fixed']])
# Decorative paving includes paths through courtyards and arcades that
# are solid in this model. End the paving where the clear passage ends.
if rebuild:
    from shapely import union_all
    paving = {}
    for i, path in enumerate(city['paths']):
        line = LineString(path['p'])
        radius = .95 if path['bike'] else .8
        hits = [tree.geometries[k].buffer(radius+.03) for tree in (blocks, fixed, cars)
                for k in tree.query(line,predicate='dwithin',distance=radius+.03)]
        if hits:
            cut = line.difference(union_all(hits))
            paving[i] = [[[round(x,3),round(z,3)] for x,z in segment.coords]
                         for segment in getattr(cut,'geoms',[cut]) if segment.length>2]
    (root/'city-paving.json').write_text(json.dumps(paving,separators=(',',':'))+'\n')
paths = STRtree([LineString(p['p']).buffer(.93 if p['bike'] else .78,cap_style='flat')
                 for p in (city if rebuild else scene)['paths']])
lanes = STRtree([LineString(r['p']).offset_curve(-1.05).buffer(max(.1,(r['w']-2.1)/2))
                 if r['parking'] else LineString(r['p']).buffer(r['w']/2)
                 for r in city['roads']])
routes = STRtree([LineString(p+[p[0]]) for p in city['loops']])
print(len(city['roads']), 'roads,', len(scene['fixtures']), 'fixtures,', len(scene['fixed']), 'fixed parts')
def conflicts(first, second, margin=0):
    return set(map(int,second.query(first.geometries,predicate='dwithin',distance=margin)[0]))

failures = {}
for name,first,second,margin in [('parking-lane',cars,lanes,0),
                               ('parking-crossing',cars,crossings,0),
                               ('paving-building',paths,blocks,0),('paving-fixed',paths,fixed,0),
                               ('paving-parking',paths,cars,0),
                               ('parking-building',cars,blocks,0),('fixed-route',fixed,routes,1.0),('building-road',blocks,roads,0),('fixed-road',fixed,roads,0),
                               ('fixed-walk',fixed,walks,.29),('fixed-parking',fixed,cars,0),
                               ('car-route',cars,routes,.97),('car-walk',cars,walks,.29),
                               ('walking-road',walks,roads,.29),('walk-building',walks,blocks,.29),
                               ('route-building',routes,blocks,.97)]:
    bad=conflicts(first,second,margin)
    print(name,len(bad))
    if bad:
        failures[name]=len(bad)
    if first is fixed and bad:
        print(Counter(tuple(round(n,2) for n in scene['fixed'][i][3:5]) for i in bad).most_common(6))
        print([scene['fixed'][i][:5] for i in sorted(bad)[:3]])

pairs = cars.query(cars.geometries,predicate="intersects")
overlaps = [(int(i),int(j)) for i,j in zip(*pairs) if i<j]
print("Parking overlaps",len(overlaps))
if overlaps:
    failures["parking overlaps"]=len(overlaps)

# Shorten or split walking routes at real display cases, planters and garden walls.
# Read uncorrected paths on rebuild, even if an older set of changes exists.
if rebuild:
    from shapely import union_all
    layout=json.loads((root/'street-fronts.json').read_text())
    replacements={}
    cleaned=[]
    for i,walk in enumerate(city['walks']):
        line=LineString(layout['detours'].get(str(i),walk['p']))
        hits=fixed.query(line,predicate='dwithin',distance=.36)
        if not len(hits):
            cleaned.append(line)
            continue
        cut=line.difference(union_all([fixed.geometries[k].buffer(.38) for k in hits]))
        parts=[[[round(x,3),round(z,3)] for x,z in section.coords]
               for section in getattr(cut,'geoms',[cut]) if section.length>6]
        replacements[i]=parts
        cleaned.extend(LineString(p) for p in parts)
    walks=STRtree(cleaned)
    (root/'city-walks.json').write_text(json.dumps(replacements,separators=(',',':'))+'\n')

# At a junction, the far end of a crossing may be in another lane. Fit
# a waiting position and a short approach on both sides independently.
def landing(k,x,z,a,side):
    def at(d):
        t = side*(city['roads'][k]['w']/2+d)
        return Point(x+cos(a)*t,z+sin(a)*t)

    def free(start,end):
        path=LineString([at(start),at(end)])
        return not (len(roads.query(path,predicate='dwithin',distance=.32)) or
                    len(routes.query(path,predicate='dwithin',distance=1.28)) or
                    any(len(tree.query(path,predicate='dwithin',distance=.32))
                        for tree in [fixed,blocks,cars]))

    for wait in [.82,.62,.46,1,1.25,1.5,1.8,2.1]:
        if not free(wait,wait+.04):
            continue
        for end in [2.42,2,1.6,1.25,1,.8,.65,wait+.04]:
            if end>wait and free(wait,end):
                return [wait,round(end-wait,3)]
    return None


landings = []
for entry in scene['crossings']:
    ends = [landing(*entry,side) for side in [-1,1]]
    landings.append(ends if all(ends) else None)
dest=root/'city-landings.json'
print('Crossing entries without two clear landings',landings.count(None))
if rebuild:
    dest.write_text(json.dumps(landings,separators=(',',':'))+'\n')
elif json.loads(dest.read_text())!=landings:
    raise SystemExit('Stale pedestrian landings')

# Order by priority so decorative items yield to required signs and signals.
priority = ['signal','crossing','sign','stop','lamp','bench','bike','cafe',
            'bin','bollard','pot','palm','cypress','tree']
occupied = defaultdict(list)
changes = {}
removed, moved, original = Counter(), Counter(), Counter()
checks = [('road',roads,.12),('crossing',crossings,.08),('walk',walks,.34),
          ('path',paths,.03),('parked',cars,.13),('building',blocks,.08),
          ('frontage',fixed,.08),('route',routes,1.06)]


def obstacle(body, x, z):
    for kind,index,dist in checks:
        if len(index.query(body,predicate='dwithin',distance=dist)):
            return kind
    for i in range(floor(x/4)-1,floor(x/4)+2):
        for j in range(floor(z/4)-1,floor(z/4)+2):
            for other in occupied.get((i,j),()):
                if body.distance(other)<.14:
                    return 'fixture'
    return None


def candidates(kind,x,z,a):
    yield x,z
    if not rebuild:
        return
    # Look along the kerb before retreating onto a wider part of the sidewalk.
    # Avoid transporting unrelated items across a road.
    if kind in ('tree','bollard'):
        return
    if kind in ('lamp','stop','signal','sign','crossing'):
        a+=1.57079632679
    u,v=cos(a),sin(a)
    for d in [.5,1,1.6,2.3,3.2,4.2,5.5,7,9,12,15]:
        if kind=='pot' and d>1:
            break
        if d>3.2 and kind not in ('signal','crossing','sign','stop'):
            break
        if d>5.5 and kind!='signal':
            break
        for along,across in [(1,0),(-1,0),(0,-1),(0,1),(.8,.6),(-.8,.6),(.8,-.6),(-.8,-.6)]:
            yield round(x+d*(along*u-across*v),3),round(z+d*(along*v+across*u),3)


for key,kind,x,z,a,w,d in sorted(scene['fixtures'],key=lambda f:priority.index(f[1])):
    for px,pz in candidates(kind,x,z,a):
        body=rectangle(px,pz,a,w,d)
        reason=obstacle(body,px,pz)
        if reason:
            if (px,pz)==(x,z):
                original[kind,reason]+=1
            continue
        if (px,pz)!=(x,z):
            if kind not in ('signal','crossing','sign','stop') and len(roads.query(LineString([(x,z),(px,pz)]),predicate='intersects')):
                continue
            changes[key]=[px,pz]
            moved[kind]+=1
        occupied[floor(px/4),floor(pz/4)].append(body)
        break
    else:
        changes[key]=None
        removed[kind]+=1
print('Original conflicts',original)
print('Moved',moved,'Omitted',removed)
if removed['signal']:
    raise SystemExit('Traffic light missing')
if not rebuild and failures:
    raise SystemExit(str(failures))
if rebuild:
    (root/'city-clearance.json').write_text(json.dumps(changes,separators=(',',':'))+'\n')
elif changes:
    raise SystemExit('Unsafe fixture placements')
