"""Run with Python 3 + Shapely 2 and four OSM map XML files (see README)."""
import sys, json, random, math, collections
from shapely import prepare
import xml.etree.ElementTree as ET
from shapely.geometry import LineString, Point, Polygon, box
from shapely import STRtree, union_all

random.seed(42)
nodes, tags, ways = {}, {}, {}
for path in sys.argv[1:]:
    for el in ET.parse(path).getroot():
        key = el.get('id')
        t = {v.get('k'): v.get('v') for v in el.findall('tag')}
        if el.tag == 'node':
            nodes[key] = ((float(el.get('lon'))-34.774)*94420, (32.0795-float(el.get('lat')))*110890)
            tags[key] = t
        elif el.tag == 'way':
            ways[key] = ([n.get('ref') for n in el.findall('nd')], t)

bounds = box(-800,-1140,1100,1140)
def xy(p):
    return [round(v,2) for v in p]

def number(value, default):
    try:
        return float(value.split()[0])
    except (ValueError, AttributeError, IndexError):
        return default

roads, lines, blocks, land, paths = [], [], [], [], []
crossings, lights, trees, signs, cars, lamps = [], [], [], [], [], []
counts = collections.Counter()
for ids,t in ways.values():
    if t.get('highway') in ('residential','living_street','unclassified','tertiary','tertiary_link','secondary','secondary_link','primary'):
        counts.update(ids)
for ids,t in ways.values():
    pts = [nodes[i] for i in ids]
    if len(pts)<2 or t.get('tunnel')=='yes' or t.get('location')=='underground': continue
    line = LineString(pts)
    if not bounds.intersects(line): continue
    if t.get('natural')=='coastline':
        coast = list(line.simplify(.4).coords)
        land.append(dict(p=[xy(v) for v in coast]+[[-3200,coast[-1][1]],[-3200,coast[0][1]]],kind='water'))
    h = t.get('highway')
    if ids[0]==ids[-1] and len(ids)>3:
        poly = Polygon(pts).buffer(0)
        if poly.geom_type!='Polygon' or poly.area<4: continue
        ring = [xy(p) for p in list(poly.simplify(.22).exterior.coords)[:-1]]
        if t.get('building') and t['building']!='no':
            levels = number(t.get('building:levels'), random.choice([3,3,4,4,5]) if poly.area>80 else 1)
            height = number(t.get('height'), levels*3.18+.85)
            if height>1: blocks.append(dict(p=ring,h=round(height,1)))
            continue
        green = t.get('leisure') in ('park','garden','playground') or t.get('landuse') in ('grass','forest') or t.get('natural') in ('wood','grassland')
        kind = 'park' if green else 'water' if t.get('natural')=='water' else 'sand' if t.get('natural')=='beach' else 'plaza' if h=='pedestrian' or t.get('place')=='square' else ''
        if kind:
            land.append(dict(p=ring,kind=kind))
            if green:
                a,b,c,d=poly.bounds
                for _ in range(int(poly.area/75)):
                    pt = Point(random.uniform(a,c), random.uniform(b,d))
                    if poly.contains(pt): trees.append(xy(pt.coords[0]))
            continue
    if h in ('footway','cycleway','pedestrian','path') and not t.get('indoor'):
        paths.append(dict(p=[xy(p) for p in line.simplify(.3).coords],bike=h=='cycleway'))
    if not any(i in counts for i in ids) or h not in ('residential','living_street','unclassified','tertiary','tertiary_link','secondary','secondary_link','primary'): continue
    if t.get('oneway')=='-1':
        ids=ids[::-1]
        line=LineString(pts[::-1])
    one = t.get('oneway') in ('yes','1','-1') or t.get('junction') in ('circular','roundabout')
    major = h.startswith(('secondary','tertiary','primary'))
    lanes = int(number(t.get('lanes'),1 if one else 2))
    parking = not major and line.length>30 and t.get('parking:both')!='no'
    width = number(t.get('width'), max(3.9,lanes*(3.25 if major else 2.95))+(2.1 if parking else 0))
    name = t.get('name:he',t.get('name',''))
    r = dict(p=[xy(p) for p in line.coords],name=name,en=t.get('name:en',''),ar=t.get('name:ar',''),one=one,lanes=lanes,w=round(width,2),limit=int(number(t.get('maxspeed'),50 if major else 30)),parking=parking,major=major)
    if r['en']=='Dizengoff' and r['p'][0]==[-15.2,-25.31]:
        r['one']=True
    index=len(roads)
    roads.append(r)
    lines.append(line)
    for i in ids:
        n=tags[i]
        if n.get('highway')=='crossing' or n.get('crossing'):
            crossings.append([index,*xy(nodes[i])])
        if n.get('highway')=='traffic_signals' or n.get('crossing')=='traffic_signals':
            lights.append([index,*xy(nodes[i])])

surface=union_all([l.buffer(r['w']/2,quad_segs=5) for l,r in zip(lines,roads)]).simplify(.09)
prepare(surface)
curbs=[]
for poly in surface.geoms:
    for ring in [poly.exterior,*poly.interiors]:
        if ring.length>3: curbs.append([xy(p) for p in ring.coords])
tree=STRtree(lines)
blockTree=STRtree([Polygon(b['p']) for b in blocks])
trees.extend(xy(nodes[i]) for i,t in tags.items() if t.get('natural')=='tree')
trees=[p for p in trees if not surface.contains(Point(p))]
def free(p):
    return not surface.contains(p) and not len(blockTree.query(p,predicate='intersects'))
for j,(r,l) in enumerate(zip(roads,lines)):
    w=r['w']/2
    for side in [-1,1]:
        for d in range(6,int(l.length)-3,6):
            a,b=l.interpolate(d-1),l.interpolate(d+1)
            angle=math.atan2(b.x-a.x,a.y-b.y)
            def shift(dist):
                p=l.interpolate(d)
                return Point(p.x+side*math.cos(angle)*dist,p.y+side*math.sin(angle)*dist)
            p=shift(w+.85)
            if not free(p): continue
            item=[*xy(p.coords[0]),round(angle,4)]
            if d==6 and r['name'] and side==1: signs.append([j,*item])
            elif d%36==0 and side==1: lamps.append(item)
            elif random.random()<.62: trees.append(item[:2])
            if r['parking'] and side==1 and d>=12 and d<l.length-9 and random.random()<.78:
                car=shift(w-1.1)
                if len(tree.query(car,predicate='dwithin',distance=7))==1:
                    cars.append([*xy(car.coords[0]),round(angle,4)])
# Widths are estimated independently of OSM buildings. Reserve room for the
# sidewalk and projecting shop fronts before snapping any decor to a wall.
from shapely.geometry.polygon import orient
envelopes = STRtree([line.buffer(r['w']/2+1.65) for line,r in zip(lines,roads)])
trimmed = []
for block in blocks:
    poly = Polygon(block['p']).buffer(0)
    hits = envelopes.query(poly,predicate='intersects')
    if not len(hits):
        trimmed.append(block)
        continue
    for i in sorted(hits):
        poly = poly.difference(envelopes.geometries[i])
    for part in getattr(poly,'geoms',[poly]):
        if part.area < 4: continue
        ring = orient(part.simplify(.06),sign=-1).exterior
        trimmed.append(dict(p=[xy(q) for q in list(ring.coords)[:-1]],h=block['h']))
blocks = trimmed
blockTree = STRtree([Polygon(b['p']) for b in blocks])
# Place shopfronts on the nearest sufficiently wide exterior wall.
walls=[]
for b in blocks:
    ring=b['p']
    for a,c in zip(ring,ring[1:]+ring[:1]):
        if math.dist(a,c)>3.2: walls.append(LineString([a,c]))
wall_tree=STRtree(walls)
shops, stops=[], []
occupied=collections.defaultdict(list)
for i,t in tags.items():
    pt=Point(nodes[i])
    if not bounds.contains(pt): continue
    if t.get('highway')=='bus_stop':
        j=int(tree.nearest(pt))
        if lines[j].distance(pt)<12 and free(pt):
            stops.append([*xy(nodes[i]),j])
    if not ('shop' in t or t.get('amenity') in ('cafe','bar','bakery','restaurant','pharmacy','fast_food')): continue
    label=t.get('name:he') or t.get('name')
    if not label: continue
    j=int(wall_tree.nearest(pt))
    wall=walls[j]
    if wall.distance(pt)>13: continue
    w=min(5.8,wall.length-.1)
    d=max(w/2,min(wall.length-w/2,wall.project(pt)))
    if any(abs(d-other)<w for other in occupied[j]): continue
    occupied[j].append(d)
    a,b=wall.coords
    shops.append(dict(p=xy(wall.interpolate(d).coords[0]),w=round(w,2),angle=round(math.atan2(b[1]-a[1],b[0]-a[0]),5),name=label[:34],kind=t.get('shop') or t.get('amenity'),street=roads[tree.nearest(pt)]['en']))
# Build circulation routes for ambient vehicles, respecting mapped way directions.
import heapq
graph=collections.defaultdict(dict)
for j,r in enumerate(roads):
    for a,b in zip(r['p'],r['p'][1:]):
        a,b=tuple(a),tuple(b)
        if a==b or not all(bounds.contains(Point(v)) for v in [a,b]): continue
        graph[a][b]=j
        if not r['one']: graph[b][a]=j

def loop(a,b):
    queue=[(0,b)]
    prev={b:None}
    best={b:0}
    while queue:
        cost,c=heapq.heappop(queue)
        if c==a: break
        if cost!=best[c]: continue
        for n,j in graph[c].items():
            if c==b and n==a: continue
            d=cost+math.dist(c,n)*(1 if roads[j]['major'] else 1.35)
            if best.get(n,math.inf)>d:
                best[n]=d
                prev[n]=c
                heapq.heappush(queue,(d,n))
    if a not in prev: return []
    route=[a]
    while route[-1]!=b: route.append(prev[route[-1]])
    return route[::-1]

loops=[]
used=set()
for a,b in [((5.62,100.24),(7.72,114.22)),((-7.88,21.47),(-3.63,48.75))]+[(a,b) for a,neighbors in graph.items() for b,j in neighbors.items() if roads[j]['major'] and math.dist(a,b)>35]+[(a,b) for a,neighbors in graph.items() for b,j in neighbors.items() if not roads[j]['major'] and math.dist(a,b)>52]:
    if (a,b) in used: continue
    route=loop(a,b)
    if not route: continue
    edges=list(zip(route,route[1:]+route[:1]))
    length=sum(math.dist(c,d) for c,d in edges)
    if length<260 or length>2600 or sum(math.dist(c,d) for c,d in edges if (c,d) in used)>.35*length: continue
    used.update(edges)
    path=[]
    for c,d in edges:
        r=roads[graph[c][d]]
        w=r['w']-(2.1 if r['parking'] else 0)
        # The parking strip stays on the same physical side in both directions.
        forward = [*c] in r['p'] and r['p'].index(list(c)) < r['p'].index(list(d))
        offset=(0 if r['one'] else w*.25)-((1.05 if forward else -1.05) if r['parking'] else 0)
        if r['en']=='Dizengoff' and r['one'] and r['lanes']==2 and -26<c[1]<124: offset=-w/4
        dist=math.dist(c,d)
        for s in [min(3,dist*.4),max(dist-3,dist*.6)]:
            x=c[0]+((d[0]-c[0])*s+(c[1]-d[1])*offset)/dist
            z=c[1]+((d[1]-c[1])*s+(d[0]-c[0])*offset)/dist
            path.append(xy((x,z)))
    loops.append(path)
# A parked vehicle may use the parking strip on its own street, but must
# clear the travel lanes, side roads, pedestrian crossings and moving fleet.
from shapely.affinity import rotate
lanes = []
for r,line in zip(roads,lines):
    if r['parking']:
        # Shapely's positive offset is the driver's right in south-positive Z.
        lanes.append(line.offset_curve(-1.05).buffer(max(.1,(r['w']-2.1)/2)))
    else:
        lanes.append(line.buffer(r['w']/2))
laneTree = STRtree(lanes)
zebras = STRtree([Point(x,z).buffer(2+roads[i]['w']/2) for i,x,z in crossings])
traffic = STRtree([LineString(route+[route[0]]) for route in loops])
parked = []
for x,z,h in cars:
    body = rotate(box(x-.94,z-2.25,x+.94,z+2.25),h,use_radians=True)
    if (len(laneTree.query(body,predicate='intersects')) or
        len(zebras.query(body,predicate='intersects')) or
        len(traffic.query(body,predicate='dwithin',distance=1.02)) or
        len(blockTree.query(body,predicate='intersects'))):
        continue
    parked.append([x,z,h])
cars = parked
# Place furniture and people on usable sidewalk intervals, cut at side streets
# and building footprints. Approximate the walking line from the curb offset.
walks, furniture, art = [], [], []
from shapely.ops import substring
roadTree=STRtree([l.buffer(r["w"]/2+.49) for l,r in zip(lines,roads)])
for j,(r,l) in enumerate(zip(roads,lines)):
    if l.length<22: continue
    busy=r['en'] in ('Dizengoff','HaMelekh George','Bograshov','Ibn Gabirol','Ben Yehuda','Frishman','Sderot David Ben Gurion','Sderot Rothschild')
    for side in (-1,1):
        path=l.offset_curve(side*(r['w']/2+(2 if busy else 1.45)),quad_segs=3)
        if path.is_empty: continue
        obstacles=blockTree.query(path,predicate='dwithin',distance=.53)
        cut=path
        for i in roadTree.query(path,predicate='intersects'):
            cut=cut.difference(roadTree.geometries[i])
        for i in obstacles: cut=cut.difference(blockTree.geometries[i].buffer(.53))
        for part in getattr(cut,'geoms',[cut]):
            if part.length<14: continue
            walks.append(dict(p=[xy(p) for p in substring(part,1,part.length-1).simplify(.08).coords],busy=busy,major=r['major']))
for i,t in tags.items():
    pt=Point(nodes[i])
    if t.get('amenity') not in ('bench','bicycle_parking','waste_basket') or not free(pt) or not bounds.contains(pt): continue
    l=lines[tree.nearest(pt)]
    d=l.project(pt)
    a,b=l.interpolate(max(0,d-1)),l.interpolate(d+1)
    furniture.append(dict(kind=t['amenity'],p=xy(nodes[i]),angle=round(math.atan2(b.y-a.y,b.x-a.x),4)))
# Photo viewpoints, not survey points. Find a nearby wall facing a public road.
for ref,x,z,kind in [
    (103793436,-16,-190,'shutter'),(157808127,-273,359,'orange'),
    (151129017,539,-165,'script'),(153083108,600,885,'figures'),
    (26441052,677,924,'sketch'),(145600261,721,964,'stencil'),
    (141897649,913,1064,'checker'),(29893073,866,1101,'block'),
    (142455080,848,479,'wild'),(53351571,-446,931,'corner'),
    (150837789,706,-662,'cabinet'),(176512415,-567,-52,'cabinet'),
    (153956249,281,310,'ink'),(145599658,779,909,'cabinet'),
    (145600127,952,1013,'lemon'),(154018432,-475,831,'wild'),
    (153980174,-414,981,'fruit'),(149181266,-405,1067,'ribbon'),
    (149181425,-672,1036,'scroll'),(149604265,-662,1009,'lemon'),
    (21664356,70,150,'cinema')]:
    pt=Point(x,z)
    choices=[]
    for j in wall_tree.query(pt,predicate='dwithin',distance=36):
        wall=walls[j]
        a,b=wall.coords
        angle=math.atan2(b[1]-a[1],b[0]-a[0])
        w=min(4.5,wall.length-.2)
        d=max(w/2,min(wall.length-w/2,wall.project(pt)))
        p=wall.interpolate(d)
        front=Point(p.x-math.sin(angle)*.95,p.y+math.cos(angle)*.95)
        if not free(front): continue
        target=lines[tree.nearest(front)]
        score=p.distance(pt)+max(0,front.distance(target)-p.distance(target))*15
        choices.append((score,j,d,angle,w,p))
    if not choices: continue
    _,j,d,angle,w,p=min(choices,key=lambda e:e[0])
    art.append(dict(ref=ref,p=xy(p.coords[0]),kind=kind,w=round(w,2),angle=round(angle,4)))
data=dict(art=art,furniture=furniture,walks=walks,loops=loops,shops=shops,stops=stops,roads=roads,blocks=blocks,land=land,paths=paths,trees=trees,curbs=curbs,lights=lights,crossings=crossings,signs=signs,cars=cars,lamps=lamps)
print({k:len(v) for k,v in data.items()})
with open('src/content/tel-aviv.json','w') as file:
    json.dump(data,file,ensure_ascii=False,separators=(',',':'))
