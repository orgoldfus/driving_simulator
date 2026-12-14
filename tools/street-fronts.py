"""Derive buildable frontage depths and median beds from the imported map (Shapely 2)."""
import json
from math import hypot, atan2, sin, cos
from pathlib import Path
from shapely import Point, Polygon, LineString, STRtree

root = Path('src/content')
city = json.loads((root/'tel-aviv.json').read_text())
notes = json.loads((root/'street-details.json').read_text())
roads = city['roads']
lines = [LineString(r['p']) for r in roads]
streets = STRtree(lines)
asphalt = STRtree([line.buffer(r['w']/2) for line, r in zip(lines, roads)])
blocks = STRtree([Polygon(b['p']).buffer(0) for b in city['blocks']])
shops = STRtree([Point(shop['p']) for shop in city['shops']])
# HaYarkon 179, looking north. Move the two walking lines behind the bays.
parking, detours = [], {}
anchor = Point(-300.7,-809)
k = int(streets.nearest(anchor))
assert roads[k]['name']=='הירקון'
h = .509
def baypoint(d, offset):
    return [round(anchor.x+d*sin(h)+offset*cos(h),2),round(anchor.y-d*cos(h)+offset*sin(h),2)]

for side, width, spacing in [(-1,7.32,3),(1,4.88,6)]:
    old = Point(baypoint(0,side*3.4))
    i = min(range(len(city['walks'])),key=lambda i: LineString(city['walks'][i]['p']).distance(old))
    route = city['walks'][i]['p']
    j = next(j for j in range(1,len(route)) if LineString(route[j-1:j+1]).distance(old)<.3)
    detour = [baypoint(d,side*width) for d in [-54,42 if side<0 else 54]]
    if route[j][1]>route[j-1][1]:
        detour.reverse()
    detours[i] = route[:j]+detour+route[j:]
    city['walks'][i]['p'] = detours[i]
    for d in range(-49,39 if side<0 else 50,spacing):
        pos = baypoint(d,-4.35 if side<0 else 3.1)
        if d%13==0 or any(hypot(x-pos[0],z-pos[1])<3 for x,z,_ in city['lamps']):
            continue
        parking.append([*pos,h+(1.42 if side<0 else 0)])

walks = STRtree([LineString(w['p']) for w in city['walks']])
bays = STRtree([Point(x,z).buffer(2.35) for x,z,_ in parking])
fronts, beds = [], []
for i, b in enumerate(city['blocks']):
    p = b['p']
    if b['h'] < 4.9:
        continue
    for j, ((x,z),(a,c)) in enumerate(zip(p,p[1:]+p[:1])):
        length = hypot(a-x,c-z)
        if length < 6:
            continue
        mx,mz = (x+a)/2,(z+c)/2
        if not (-815<mx<1115 and abs(mz)<1155):
            continue
        u,v = (a-x)/length,(c-z)/length
        mid = Point(mx,mz)
        k = int(streets.nearest(mid))
        q = lines[k].interpolate(lines[k].project(mid))
        dist = mid.distance(q)
        if dist>25 or (q.y-mz)*u-(q.x-mx)*v < .74*dist:
            continue
        def at(dx,d):
            return (mx+dx*u-d*v, mz+dx*v+d*u)
        if len(blocks.query(LineString([at(0,.1),q]),predicate='intersects')):
            continue
        shop = int(bool(len(shops.query(LineString([(x,z),(a,c)]),predicate='dwithin',distance=.2))))
        # Reserve a clear walking route and reject projections into another parcel or traffic.
        for depth in [3.5,2.6,1.9,1.2,.6,0]:
            if not depth:
                break
            w = min(6,length*.44)
            area = Polygon([at(-w,.03),at(w,.03),at(w,depth),at(-w,depth)])
            if not (len(blocks.query(area,predicate='intersects')) or len(bays.query(area,predicate='intersects')) or
                    len(asphalt.query(area,predicate='dwithin',distance=.6)) or
                    len(walks.query(area,predicate='dwithin',distance=.45))):
                break
        fronts.append([i,j,k,depth,shop])

# The median is to the left of each one-way carriageway. Pair opposite
# directions only and build from one side so the planting isn't doubled.
for k,(line,r) in enumerate(zip(lines,roads)):
    name = r['name']
    if not r['one'] or not ('avenue' in notes.get(name,'') or name in ['אבן גבירול',"ז'בוטינסקי",'שאול המלך']):
        continue
    for d in range(3,int(line.length),6):
        a,b = line.interpolate(d-1),line.interpolate(d+1)
        dx,dz = b.x-a.x,b.y-a.y
        if (dz if abs(dz)>abs(dx) else dx)<0 or hypot(dx,dz)<1:
            continue
        p = line.interpolate(d)
        for m in sorted(streets.query(p,predicate='dwithin',distance=26)):
            if m==k or roads[m]['name']!=name:
                continue
            t = lines[m].project(p)
            q = lines[m].interpolate(t)
            if t<1 or t>lines[m].length-1:
                continue
            e = lines[m].interpolate(t+1)
            if (e.x-q.x)*dx+(e.y-q.y)*dz > -1.5:
                continue
            gap = p.distance(q)-(r['w']+roads[m]['w'])/2
            if gap<1 or (q.x-p.x)*dz-(q.y-p.y)*dx<1.9*p.distance(q):
                continue
            x,z = (p.x+q.x)/2,(p.y+q.y)/2
            width = min(gap-.3,10)
            if abs(z)>1140 or x>1100 or x< -800:
                continue
            if any(hypot(x-cx,z-cz)<6 for _,cx,cz in city['crossings']):
                continue
            length = hypot(dx,dz)
            strip = LineString([(x+s*dx/length,z+s*dz/length) for s in (-3,3)])
            if len(asphalt.query(strip,predicate='dwithin',distance=width/2)):
                continue
            beds.append([round(x,2),round(z,2),round(atan2(dz,dx),4),round(width,2),k])
            break
# Replace generic trees on the promenade and around new median plantings.
planting = []
median = STRtree([Point(b[:2]) for b in beds])
for i, coords in enumerate(city['trees']):
    pt = Point(coords)
    k = int(streets.nearest(pt))
    name = roads[k]['name']
    if len(bays.query(pt,predicate='intersects')) or len(median.query(pt,predicate='dwithin',distance=2.7)) or (
            name in ('הירקון','אבן גבירול','שינקין','אלנבי','בוגרשוב','המלך ג׳ורג׳') and
            pt.distance(lines[k]) < roads[k]['w']/2+1.1 and i%3):
        # Open up the sight lines on shopping streets and the seafront.
        planting.append([i,'skip'])
    elif pt.distance(lines[k]) < roads[k]['w']/2+2:
        if name=='הוברמן' and pt.x<lines[k].interpolate(lines[k].project(pt)).x:
            planting.append([i,'cypress'])
        elif name=='הרברט סמואל' or ('palm' in notes.get(name,'') and name!='אבן גבירול' and i%4==1):
            planting.append([i,'palm'])
        elif 'tree' in notes.get(name,'') or 'avenue' in notes.get(name,''):
            planting.append([i,'large'])
print(len(fronts),'facades',len(beds),'median sections')
(root/'street-fronts.json').write_text(json.dumps(dict(fronts=fronts,beds=beds,planting=planting,parking=parking,detours=detours),separators=(',',':'))+'\n')
