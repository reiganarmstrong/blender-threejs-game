"""Monuments that stand between the trail and the painted sky.

Coordinates are X right, Y up, Z toward the player. Every mesh carries masks
instead of paint, so the game can tint it with the forest around it:
colour R is shade, G is glow, B is leaf or moss. UV.x is how far a part sways.
"""
import random
import sys
from math import cos, exp, pi, sin
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]
rand = random.Random(7)
V = Vector
only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def smooth(a, b, x):
    k = max(0.0, min(1.0, (x - a) / (b - a)))
    return k * k * (3 - 2 * k)


def spread(a, b):
    return a + (b - a) * rand.random()


def spin(size=1.0):
    return V((spread(-size, size), spread(-size, size), spread(-size, size)))


def spline(points, step):
    """Catmull-Rom through (x, y, z, r) knots, sampled about every `step`."""
    pts = [tuple(p) for p in points]
    out = []
    for i in range(len(pts) - 1):
        a, b, c, d = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(len(pts) - 1, i + 2)]
        n = max(1, round((V(c[:3]) - V(b[:3])).length / step))
        for j in range(n):
            t = j / n
            out.append(tuple(
                0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3)
                for p, q, r, s in zip(a, b, c, d)))
    return out + [pts[-1]]


class Form:
    def __init__(self):
        self.v, self.f, self.glow, self.leaf, self.sway = [], [], [], [], []
        self.ink = {}  # Vertices to darken by hand, such as a closed eyelid.

    def add(self, verts, faces, glow=0.0, leaf=0.0, sway=0.0):
        """Masks may be one number or a list with one entry per vertex."""
        n = len(self.v)
        self.v += [V(p) for p in verts]
        self.f += [tuple(i + n for i in f) for f in faces]
        for mine, value in ((self.glow, glow), (self.leaf, leaf), (self.sway, sway)):
            mine += value if isinstance(value, list) else [value] * len(verts)

    def rings(self, rows, closed=True, **masks):
        n = len(rows[0])
        faces = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)
                 for i in range(len(rows) - 1) for j in range(n if closed else n - 1)]
        self.add([p for r in rows for p in r], faces, **masks)

    def limb(self, knots, step=1.4, sides=9, ridge=0.13, leaf=0.0, glow=0.0, sway=None, crack=0.0):
        """A root or bough whose fibres wind around it. `crack` lights the furrows."""
        path = spline(knots, step)
        phase, folds = rand.random() * 6, 3 + rand.randrange(2)
        rows, light, move = [], [], []
        side = None
        for i, (x, y, z, r) in enumerate(path):
            r = max(r, 0.01)
            a, b = V(path[max(0, i - 1)][:3]), V(path[min(len(path) - 1, i + 1)][:3])
            along = (b - a).normalized()
            if side is None:
                side = along.cross(V((0.31, 0.2, 1))).normalized()
            side = (side - along * side.dot(along)).normalized()
            up = along.cross(side)
            row = []
            for j in range(sides):
                t = 2 * pi * j / sides
                fold = sin(folds * t + phase + i * 0.3) + 0.5 * sin(5 * t - i * 0.23 + phase)
                rough = noise.noise(V((x, y, z)) * 0.5 + V((cos(t), sin(t), phase)) * 1.3)
                row.append(V((x, y, z)) + (side * cos(t) + up * sin(t)) * r * (1 + ridge * fold + 0.22 * rough))
                light.append(glow + crack * smooth(0.75, 1.35, -fold + 0.9 * rough))
                move.append((sway or 0) * (i / max(1, len(path) - 1)) ** 2)
            rows.append(row)
        self.rings(rows, leaf=leaf, glow=light, sway=move)
        return path

    def ball(self, at, size, n=12, rough=0.0, freq=0.2, **masks):
        rows = []
        for i in range(n + 1):
            a = pi * i / n
            row = []
            for j in range(n * 2):
                b = pi * j / n
                d = V((sin(a) * cos(b), cos(a), sin(a) * sin(b)))
                p = V((d.x * size[0], d.y * size[1], d.z * size[2])) + V(at)
                row.append(p + d * rough * noise.fractal(p * freq, 0.9, 2.1, 4))
            rows.append(row)
        self.rings(rows, **masks)

    def petal(self, at, along, across, size, width, glow=0.0, sway=0.0):
        """One leaf: a folded diamond, cheap enough for thousands."""
        along, across = along.normalized(), across.normalized()
        a, tip = V(at), V(at) + along * size
        mid = a + along * size * 0.45
        lift = along.cross(across) * size * 0.12
        self.add([a, mid + across * width + lift, tip, mid - across * width + lift], [(0, 1, 2, 3)],
                 glow=[glow * 0.3, glow * 0.7, glow, glow * 0.7], leaf=1.0, sway=sway)

    def tuft(self, at, size, count, leaf, glow=0.0, sway=0.25, flat=0.55):
        """A cloud of leaves with its bright crown on top and a ragged skirt."""
        at = V(at)
        for _ in range(int(count * 1.5)):
            d = spin().normalized()
            p = at + V((d.x * size, d.y * size * flat, d.z * size * 0.7)) * spread(0.55, 1.05)
            along = (d + spin(0.7) + V((0, -0.35, 0)))
            self.petal(p, along, along.cross(spin()), leaf * spread(0.55, 1.15), leaf * 0.27,
                       glow * (0.5 + 0.5 * d.y) * rand.random(), sway)

    def raceme(self, at, length, width=0.55, glow=0.25, step=0.42):
        """Wisteria: a tapering tassel of petals that swings from its root."""
        at = V(at)
        n = max(3, int(length / step))
        for i in range(n):
            k = i / n
            r = width * (1 - k) ** 0.7 * smooth(-0.15, 0.2, k)
            for j in range(4):
                a = j * pi / 2 + i * 1.1
                out = V((cos(a), 0, sin(a)))
                p = at + V((0, -length * k, 0)) + out * r * 0.35
                self.petal(p, out + V((0, -1.1, 0)), out.cross(V((0, 1, 0))), r * 0.9 + 0.22, r * 0.34 + 0.09,
                           glow * (0.35 + k * 0.65), 0.1 + k * k * 0.9)

    def vine(self, a, b, sag, r=0.09, leaves=8):
        a, b = V(a), V(b)
        mid = a.lerp(b, 0.5) + V((0, -sag, 0))
        path = self.limb([(*a, r), (*mid, r * 0.8), (*b, r * 0.7)], 1.2, 4, 0, leaf=0.6, sway=0.1)
        for i in range(leaves):
            p = V(path[int((i + 0.5) / leaves * len(path))][:3])
            self.petal(p, V((spread(-0.6, 0.6), -1, 0.2)), V((1, 0, 0.4)), 0.8, 0.26, 0, 0.3)

    def tassel(self, at, length, leaves=None):
        """A hanging creeper with leaves in pairs."""
        at = V(at)
        self.limb([(*at, 0.07), (at.x + spread(-0.4, 0.4), at.y - length * 0.5, at.z, 0.055), (at.x, at.y - length, at.z, 0.02)],
                  1.6, 3, 0, leaf=0.7, sway=0.8)
        for i in range(leaves or int(length / 0.75)):
            k = (i + 1) / (leaves or int(length / 0.75))
            for d in (-1, 1):
                self.petal(at + V((0, -length * k, 0)), V((d, -0.75, spread(-0.4, 0.4))), V((0.2, 0.5, 1)), spread(0.45, 0.85), 0.19,
                           0, 0.8 * k * k)

    def voxel(self, size, ease=2):
        """Fuse everything added so far into one skin, as if it grew together."""
        ob = self.object("fuse")
        mod = ob.modifiers.new("skin", "REMESH")
        mod.mode, mod.voxel_size = "VOXEL", size
        soft = ob.modifiers.new("soft", "SMOOTH")
        soft.iterations, soft.factor = ease, 0.6
        done = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        out = Form()
        out.add([V((p.co.x, p.co.z, -p.co.y)) for p in done.vertices], [tuple(p.vertices) for p in done.polygons])
        bpy.data.objects.remove(ob)
        return out

    def weather(self, amount, freq, seams=0.9):
        mesh = self.mesh("weather")
        for i, vert in enumerate(mesh.vertices):
            n = V((vert.normal.x, vert.normal.z, -vert.normal.y))
            p = self.v[i]
            # Broad slabs with sharp seams read as stone at any distance.
            seam = abs(noise.noise(p * freq * 1.7))
            self.v[i] = p + n * amount * (noise.fractal(p * freq, 1, 2, 4) - seams * exp(-(seam / 0.045) ** 2))
        bpy.data.meshes.remove(mesh)

    def carve(self, path, width, depth, towards=V((0, 0, -1)), glow=0.0, ink=0.0):
        """Press a groove along a line drawn over the front of the form."""
        pts = [V(p[:3]) for p in spline([(*p, 0) for p in path], width * 0.4)]
        for i, p in enumerate(self.v):
            if p.z < 0:
                continue
            d = min(((p.x - q.x) ** 2 + (p.y - q.y) ** 2) for q in pts)
            k = exp(-d / width ** 2)
            self.v[i] = p + towards * depth * k
            self.glow[i] = max(self.glow[i], glow * k)
            self.ink[i] = max(self.ink.get(i, 0), ink * k)

    def merge(self, other, at=(0, 0, 0), scale=1.0):
        self.ink.update({i + len(self.v): k for i, k in other.ink.items()})
        self.add([p * scale + V(at) for p in other.v], other.f, list(other.glow), list(other.leaf), list(other.sway))

    def mesh(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([(p.x, -p.z, p.y) for p in self.v], [], self.f)
        shell = bmesh.new()
        shell.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(shell, faces=shell.faces)
        shell.to_mesh(mesh)
        shell.free()
        mesh.update()
        return mesh

    def object(self, name):
        ob = bpy.data.objects.new(name, self.mesh(name))
        bpy.context.collection.objects.link(ob)
        return ob

    def finish(self, name, moss=0.6, reach=7.0):
        ob = self.object(name)
        mesh = ob.data
        tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], self.f)
        attr = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
        uv = mesh.uv_layers.new(name="UVMap")
        rays = [spin().normalized() for _ in range(18)]
        for i, vert in enumerate(mesh.vertices):
            n, p = vert.normal, vert.co
            leaf = self.leaf[i]
            if leaf < 0.5:
                # Moss settles wherever rain would.
                leaf = max(leaf, moss * smooth(0.25, 0.8, n.z + 0.5 * noise.noise(p * 0.35)))
                open_ = 0
                for ray in rays:
                    d = ray if ray.dot(n) > 0 else -ray
                    hit = tree.ray_cast(p + n * 0.08, d, reach)
                    open_ += 1 if hit[0] is None else (hit[3] / reach) ** 2 * 0.6
                shade = open_ / len(rays) * (1 - self.ink.get(i, 0))
            else:
                shade = 0.62 + 0.38 * noise.noise(p * 0.3) + 0.12 * noise.noise(p * 1.9)
            attr.data[i].color = (max(0.04, min(1, shade)), min(1, self.glow[i]), leaf, 1)
        for loop in mesh.loops:
            uv.data[loop.index].uv = (self.sway[loop.vertex_index], 0)
        for poly in mesh.polygons:
            poly.use_smooth = True
        mat = bpy.data.materials.get("Vista") or bpy.data.materials.new("Vista")
        mesh.materials.append(mat)
        print(name, len(mesh.vertices), "verts", len(mesh.polygons), "faces")


def bell(form, at, rows, sides, wave=None, **masks):
    """A lathe around Y through (radius, y) rows. `wave(angle, row)` bends each point."""
    at = V(at)
    out = []
    for i, (r, y) in enumerate(rows):
        row = []
        for j in range(sides):
            a = 2 * pi * j / sides
            dr, dy = wave(a, i / (len(rows) - 1)) if wave else (0, 0)
            row.append(at + V(((r + dr) * cos(a), y + dy, (r + dr) * sin(a))))
        out.append(row)
    form.rings(out, **masks)


def mushroom():
    # A nodding cap, half closed for the night. Only the gills are awake.
    f = Form()
    f.limb([(-1.5, -7, 0, 1.7), (-0.9, -2, 0, 0.95), (0.3, 3, 0, 0.72), (0.15, 7.4, 0, 0.9)], 0.8, 14, 0.07)
    f.limb([(-1.2, -7, 1, 1), (-2.4, -2.6, 0.9, 0.4), (-3.1, 0.6, 0.8, 0.24), (-2.7, 2, 0.8, 0.02)], 0.8, 8)
    tilt = lambda a: 0.75 * cos(a - 0.4)
    bell(f, (0.15, 7, 0), [(0.02, 4.3), (1.5, 4.1), (3, 3.35), (4.4, 1.9), (5.2, 0.1), (5.35, -1.2), (5.15, -1.75)], 48,
         lambda a, k: (0.22 * k * sin(5 * a), k * k * (tilt(a) * -1 + 0.24 * sin(7 * a))), leaf=0.42,
         glow=[0.5 * (i / 6) ** 5 for i in range(7) for _ in range(48)])
    ribs = 96
    inside = [(5.15, -1.75), (4.6, -0.75), (3.4, 0.35), (1.9, 0.9), (0.7, 0.65)]
    rows, light = [], []
    for i, (r, y) in enumerate(inside):
        k = 1 - i / 4
        row = []
        for j in range(ribs):
            a = 2 * pi * j / ribs
            fin = -0.34 * (j % 2) * sin(pi * min(1, (i + 0.4) / 4))
            row.append(V((0.15 + r * cos(a) * (1 + 0.04 * k * sin(5 * a)), 7 + y + fin + k * k * (0.24 * sin(7 * a) - tilt(a)), r * sin(a))))
            light.append((0.35 + 0.65 * (j % 2)) * (0.45 + 0.55 * (1 - k)))
        rows.append(row)
    f.rings(rows, glow=light)
    for _ in range(22):
        a, k = spread(0, 2 * pi), spread(0.25, 0.9)
        r = 4.9 * k
        f.ball((0.15 + r * cos(a), 7 + 4.35 - 3.6 * k ** 2.6 - 0.9 * k ** 4 * cos(a), r * sin(a)), (0.3, 0.12, 0.3), 5, glow=0.5)
    for i in range(16):
        a = 2 * pi * i / 16
        f.tassel((0.15 + 5 * cos(a), 5.4 - tilt(a), 5 * sin(a)), spread(1, 2.8))
    f.finish("Mushroom", 0.25)


def arch():
    # Five roots thicker than houses, braided over the valley.
    f = Form()
    n = 14
    for strand in range(6):
        knots = []
        for i in range(n + 1):
            k = i / n
            a = pi * (1 - k)
            twist = strand * pi / 3 + k * 7.2
            open_ = 1.45 + 3.2 * (abs(k - 0.5) * 2) ** 3
            x = 21 * cos(a) + cos(twist) * open_
            y = 23 * sin(a) ** 0.72 - 4 + sin(twist) * open_ * 0.7
            knots.append((x, y, sin(twist) * open_ * 0.9, 1.35 + 0.5 * sin(strand * 2 + k * 5) + 0.6 * abs(k - 0.5)))
        for end, x in ((0, knots[0][0]), (n + 2, knots[-1][0])):
            knots.insert(end, (x * 1.12, -14, 0, 0.8))
        path = f.limb(knots, 1.5, 11, 0.12)
        for i in range(3, len(path) - 3):
            x, y, z, r = path[i]
            if rand.random() < 0.22:
                f.tuft((x, y + r, z), spread(1, 2.1), 16, 1.1)
            if rand.random() < 0.3 and y > 5:
                f.tassel((x, y - r, z), spread(2.5, 8.5))
    for d in (-1, 1):
        for i in range(6):
            x = d * 21 + spread(-1.5, 1.5)
            foot = d * spread(22, 31) if i < 4 else d * spread(12, 17)
            girth = spread(0.7, 1.9)
            f.limb([(x - d * 1.6, 13, 0, 0.1), (x + d * 0.4, 5, spread(-1, 1), girth), ((x + foot) / 2 + spread(-1, 1), 1, spread(0, 3), girth * 0.9),
                    (foot, -3 + spread(-1, 1), spread(-1, 5), girth * 0.75), (foot + (foot - x) * 0.7, -14, 2, girth * 0.6)], 1.6, 9, 0.18)
    # Saplings have rooted along its back.
    for x, h in ((-11, 5), (4, 7), (12, 4)):
        y = 23 * (1 - (x / 21) ** 2) ** 0.36 - 2.6
        f.limb([(x, y, 0, 0.55), (x + 0.5, y + h * 0.5, 0, 0.32), (x + 1.3, y + h, 0, 0.12)], 1, 6)
        for _ in range(4):
            f.tuft((x + 1 + spread(-2, 2), y + h + spread(-0.8, 1), spread(-1, 1)), 1.7, 22, 1)
    f.finish("Arch")


def lantern():
    # A bellflower the size of a cottage, lit from inside.
    f = Form()
    f.limb([(5, 34, 0, 0.55), (3.8, 20, 0, 0.42), (2.8, 12.2, 0, 0.3), (0.9, 9.6, 0, 0.26), (0, 7.4, 0, 0.42)], 1.1, 8, 0.1, leaf=0.3)
    for y in (13, 18, 24):
        for d in (-1, 1):
            f.petal((3 + (y - 12) * 0.09, y, 0), V((d, -0.25, 0.2)), V((0, 0.4, 1)), 3, 0.7)
    sides = 60

    def lobes(a, k):
        point = abs(cos(3 * a)) ** 1.4
        return 1.35 * k ** 5 * point + 0.12 * abs(sin(3 * a)) * -k, -2.1 * smooth(0.6, 1, k) * point + 0.5 * k ** 6

    outer = [(0.4, 7.3), (1.5, 6.9), (2.3, 5.8), (2.65, 4.2), (2.8, 2.6), (3.1, 1.2), (3.7, 0.3)]
    rows = len(outer)
    # Light soaks through the thin skin and gathers toward the open mouth.
    bell(f, (0, 0, 0), outer, sides, lobes, leaf=0.5,
         glow=[0.12 + 0.5 * (i / (rows - 1)) ** 1.6 * (0.45 + 0.55 * abs(cos(3 * 2 * pi * j / sides))) for i in range(rows) for j in range(sides)])
    bell(f, (0, 0, 0), [(r * 0.94, y) for r, y in outer[::-1]], sides, lambda a, k: lobes(a, 1 - k), glow=1.0)
    for i in range(5):
        a = i * 2 * pi / 5
        f.limb([(0, 6, 0, 0.12), (0.7 * cos(a), 1, 0.7 * sin(a), 0.1), (1.1 * cos(a), -1.5, 1.1 * sin(a), 0.07)], 1, 5, 0, glow=0.9)
        f.ball((1.1 * cos(a), -1.7, 1.1 * sin(a)), (0.27, 0.4, 0.27), 6, glow=1.0)
    for i in range(6):
        a = i * pi / 3
        f.petal((0, 7.4, 0), V((cos(a), -0.55, sin(a))), V((-sin(a), 0, cos(a))), 2.6, 0.55)
    f.finish("LanternFlower", 0.2)


def cliff():
    # A shelf of root-bound rock. Water spills from the notch at (0, 30).
    f = Form()
    for x, y, z, w, h, d in ((-6, 13, -4, 8, 19, 6), (6, 11, -4, 8, 19, 6), (0, 12, -6, 9, 17, 5), (-13, 5, -4, 6, 17, 5), (13, 4, -3, 6, 15, 5),
                             (-4, 27, -4, 4, 4, 4), (5, 26, -4, 5, 4, 4)):
        f.ball((x, y, z), (w, h, d), 14)
    f = f.voxel(0.95, 2)
    f.weather(1.5, 0.16)
    for x in (-15, -11, -7.5, -4.2, 4, 7, 11, 15):
        top = 29 - abs(x) * 0.62
        f.limb([(x * 0.86, top, -5, 0.5), (x, top - 0.8, 0.8, 0.8), (x + spread(-1.6, 1.6), top * 0.5, 3.3 - abs(x) * 0.1, 0.7),
                (x + spread(-2, 2), -2, 3, 0.95), (x, -14, 2, 1)], 1.6, 8)
    for x in (-13, -9, -5.4, 5.6, 9.5, 14):
        top = 30.5 - abs(x) * 0.62
        for _ in range(3):
            f.tuft((x + spread(-1.6, 1.6), top + spread(0, 1.4), spread(-3, 1)), spread(1.2, 2.3), 22, 1.1)
        for _ in range(3):
            f.tassel((x + spread(-2, 2), top - 1, 1.9), spread(3, 9))
    for x, h in ((-8, 9), (10, 7)):
        y = 25
        f.limb([(x, y - 3, -4, 0.9), (x - 0.6, y + h * 0.5, -4, 0.55), (x + 1.4, y + h, -4, 0.2)], 1.1, 8)
        for _ in range(7):
            f.tuft((x + 1 + spread(-3.4, 3.4), y + h + spread(-1.2, 1.6), -4 + spread(-1.5, 1.5)), 2.1, 24, 1.1)
    f.finish("Cliff", 0.7)


def column(f, x, y, z, h, r=0.62, lean=0.0):
    rows = []
    for i in range(9):
        k = i / 8
        flare = 1 + 0.42 * (exp(-k * 12) + (exp(-(1 - k) * 12) if h > 5 else 0))
        row = []
        for j in range(16):
            a = j * pi / 8
            rr = r * flare * (1 - 0.1 * (j % 2)) * (1 + 0.1 * noise.noise(V((x + cos(a), k * h, sin(a)))))
            row.append(V((x + rr * cos(a) + lean * k * h, y + k * h + (0.5 * noise.noise(V((cos(a) * 2, x, sin(a)))) if i == 8 else 0), z + rr * sin(a))))
        rows.append(row)
    f.rings(rows)


def stones(f, points, size):
    """Voussoirs along a curve. Each block sits a little out of true."""
    path = spline([(*p, 0) for p in points], size * 0.92)
    for i in range(len(path) - 1):
        a, b = V(path[i][:3]), V(path[i + 1][:3])
        along = (b - a).normalized()
        out = along.cross(V((0, 0, 1)))
        wide, deep = size * spread(0.5, 0.6), size * spread(0.5, 0.62)
        mid = (a + b) / 2 + spin(size * 0.05)
        box = [mid + along * sx * size * 0.44 + out * sy * wide + V((0, 0, sz * deep)) + spin(size * 0.05)
               for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
        # Keep each face separate, or smoothing would melt the cut edges.
        for face in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
            corners = [box[c] for c in face]
            facing = (corners[1] - corners[0]).cross(corners[2] - corners[0]).dot(sum(corners, V()) / 4 - mid)
            f.add(corners if facing > 0 else corners[::-1], [(0, 1, 2, 3)])


def wisteria(f, x, y, z, h, lean, fall):
    """A twisted trunk with a parasol of blossom."""
    top = V((x + lean, y + h, z))
    f.limb([(x - lean * 0.2, y - 1, z, 1), (x - lean * 0.1, y + h * 0.35, z + 0.3, 0.6), (x + lean * 0.7, y + h * 0.7, z, 0.5), (*top, 0.3)], 0.8, 9, 0.2)
    for i in range(7):
        a = i * 2 * pi / 7 + 0.3
        reach = spread(3, 5.2)
        tip = top + V((cos(a) * reach, spread(-0.6, 1), sin(a) * reach * 0.6))
        f.limb([(*(top - V((lean * 0.2, 1.4, 0))), 0.3), (*(top.lerp(tip, 0.5) + V((0, 0.9, 0))), 0.2), (*tip, 0.05)], 1, 6)
        for k in (0.45, 0.75, 1):
            p = top.lerp(tip, k) + V((0, 0.5, 0))
            f.tuft(p, 1.45, 15, 0.9, 0.2)
            for _ in range(2):
                f.raceme(p + spin(0.9), fall * spread(0.5, 1.1), 0.62)


def island():
    # A piece of an old temple garden that never came down.
    f = Form()
    f.ball((0, -1, 0), (10, 2.4, 6), 14)
    for x, d, w in ((-5, 6, 3.4), (-1, 11, 4.4), (4, 7.5, 3.8), (7.3, 4, 2)):
        f.ball((x, -2 - d * 0.42, 0), (w, d * 0.62, w * 0.9), 10)
    f = f.voxel(0.7, 1)
    f.weather(1.15, 0.24)
    for x, h, z in ((-6.6, 7.4, 0.5), (-3.4, 7.4, 0.5), (-0.2, 4.2, 0.5), (3, 2.2, 0.8)):
        column(f, x, 0.7, z, h)
    stones(f, [(-7.9, 8.6, 0.5), (-5, 8.8, 0.5), (-2.1, 8.5, 0.5)], 1.1)
    stones(f, [(-6.6, 9.6, 0.5), (-5, 10.4, 0.5), (-3.5, 9.7, 0.5)], 0.9)
    for i in range(4):
        stones(f, [(-7.6 - i * 0.2, 1.1 - i * 0.34, 2.4 + i * 0.7), (-2.4 + i * 0.2, 1.1 - i * 0.34, 2.4 + i * 0.7)], 1.1)
    wisteria(f, 5.4, 0.6, -0.4, 7, 1.2, 5)
    for _ in range(20):
        a = spread(0, pi)
        x, z = 9.5 * cos(a), 5.4 * sin(a)
        f.tuft((x, -0.4, z), 1.2, 9, 0.9, 0.1)
        f.raceme((x, -0.8, z), spread(2, 6.5), 0.6)
    for x in (-6, -2.5, 0.5, 3.5, 6):
        d = 13 - abs(x + 0.5) * 1.4
        f.limb([(x, -2, 2.6, 0.5), (x + 0.7, -d * 0.6, 2, 0.36), (x + spread(-1, 1), -d, 0.7, 0.2), (x + spread(-2, 2), -d - 5, 0, 0.02)], 1.2, 7, sway=0.2)
    f.finish("Island", 0.75)


def gate():
    # A broken ring of dressed stone, taken back by the roots.
    f = Form()
    turn = lambda a, r=10.0: (r * cos(a), 11 + r * sin(a), 0)
    stones(f, [turn(a) for a in [(-0.32 + i * 0.16) * pi for i in range(8)]], 2.1)
    stones(f, [turn(a) for a in [(0.92 + i * 0.13) * pi for i in range(4)]], 2.1)
    stones(f, [turn(a, 7.9) for a in [(-0.3 + i * 0.16) * pi for i in range(7)]], 0.8)
    for x, h in ((-17, 9), (-13.6, 14), (14, 12), (17.5, 6)):
        column(f, x, -2, 0, h, 0.95, 0.015 * (1 if x < 0 else -1))
    stones(f, [(-18.6, 7.8, 0), (-16, 7.9, 0)], 1.3)
    for i in range(4):
        stones(f, [(-9 - i * 0.5, 1 - i, 1.5 + i), (9 + i * 0.5, 1 - i, 1.5 + i)], 1.5)
    for d, lift in ((1, 0), (-1, -0.6)):
        knots = [(d * (12.4 + 0.5 * sin(i * 1.7)) * cos(i * 0.24 - 0.5), 11 + (11.6 + 0.7 * cos(i * 1.3)) * sin(i * 0.24 - 0.5), 1.2 * cos(i * 1.1), 1.15 - i * 0.1)
                 for i in range(9 if d > 0 else 5)]
        path = f.limb([(d * 14, -10, 2, 1.8)] + knots, 1.2, 9, 0.18)
        for x, y, z, r in path[8::3]:
            f.tuft((x, y + r, z), 1.6, 18, 1, 0.15)
            f.raceme((x + spread(-0.6, 0.6), y - r, z + 0.4), spread(2.5, 7), 0.7)
            f.raceme((x + spread(-1.2, 1.2), y, z + 0.8), spread(1.6, 4), 0.6)
    f.finish("Gate", 0.7)


def antler(f, d):
    """Half of the crown that holds the moon."""
    path = f.limb([(d * 4.6, 23, -1, 1.7), (d * 8.4, 28, -1.6, 1.25), (d * 13.4, 34, -1.6, 0.95), (d * 14.6, 42, -1.4, 0.7), (d * 11.8, 49, -1, 0.4), (d * 7.4, 53, -0.6, 0.06)],
                  1.1, 10, 0.17)
    for i, (reach, lift, size) in {5: (6, 3, 0.7), 11: (7, 6, 0.62), 16: (5.6, 5.4, 0.5), 21: (5, 6, 0.42), 26: (4, 4, 0.3)}.items():
        x, y, z, _ = path[min(i, len(path) - 1)]
        tip = V((x + d * reach, y + lift, z + spread(-1, 1)))
        f.limb([(x, y, z, size), (x + d * reach * 0.6, y + lift * 0.3, z, size * 0.7), (*tip, 0.05)], 1, 7, 0.15)
        f.limb([(x + d * reach * 0.5, y + lift * 0.25, z, size * 0.5), (x + d * reach * 0.75, y + lift * 1.1, z, 0.04)], 1, 5)
        for k in (0.55, 0.8, 1):
            p = V((x, y, z)).lerp(tip, k)
            f.tuft(p + V((0, 0.4, 0)), 1.7, 16, 1.05, 0.2)
            for _ in range(2):
                f.raceme(p + spin(0.8), spread(3, 7.5), 0.7, 0.4)


def guardian():
    # An old giant asleep on its folded arms. Its antlers have become trees.
    body = Form()
    body.ball((0, 4, -9), (21, 17, 7), 16)
    for d in (-1, 1):
        body.ball((d * 17.5, 9, -6), (8.4, 9, 6.6), 14)
        # Folded arms, one laid over the other, make its pillow.
        body.limb([(d * 22, 10, -4, 4), (d * 22.5, 2, 1, 5), (d * 13, 0.4, 5.4, 4.2), (d * 3, 2.4 + d * 0.9, 6.6 + d, 3.5), (-d * 6, 2.6 + d * 0.9, 6.4 + d, 3), (-d * 11, 1.6 + d, 4.6 + d, 0.4)], 1.2, 14, 0.02)
    body = body.voxel(0.95, 1)
    body.weather(1, 0.11, 0.35)

    head = Form()
    head.ball((0, 15.4, 0), (9.6, 10.4, 7.2), 18)
    head.ball((0, 8.6, 1.4), (7.2, 4.6, 5.2), 12)
    for d in (-1, 1):
        head.ball((d * 5.4, 11, 3.2), (3.7, 3, 3.3), 12)
        # Heavy brows shelter the lids.
        head.limb([(d * 1.2, 18.7, 7, 0.9), (d * 4.4, 20.1, 6.7, 1.3), (d * 8.6, 18.4, 3.6, 0.9)], 0.7, 9, 0)
        head.ball((d * 4.4, 15.4, 5.1), (2.9, 2.1, 1.9), 14)
        head.limb([(d * 8.8, 14, -1, 1.7), (d * 12.4, 16, -1.6, 1.4), (d * 16, 14.6, -2, 0.2)], 0.8, 9, 0)
    head.limb([(0, 20, 6.3, 0.9), (0, 16.4, 7.4, 0.95), (0, 13.2, 8.5, 1.45), (0, 11.8, 7.2, 1)], 0.7, 10, 0)
    head = head.voxel(0.42, 3)
    head.weather(0.22, 0.2, 0.2)
    for d in (-1, 1):
        # The lids rest in one long downward curve, dark enough to read across the valley.
        head.carve([(d * 1.6, 15.5, 0), (d * 3, 14.4, 0), (d * 4.6, 14.1, 0), (d * 6.2, 14.6, 0), (d * 7.4, 15.8, 0)], 0.36, 0.8, ink=0.9)
        head.carve([(d * 1.7, 17.2, 0), (d * 4.4, 18, 0), (d * 7.2, 17, 0)], 0.75, 0.9, ink=0.6)
        # Old carvings follow the cheeks. They wake with the eyes.
        curl = [(d * (5.9 + (0.25 + i * 0.13) * cos(i * 0.75)), 11.2 + (0.25 + i * 0.13) * sin(i * 0.75), 0) for i in range(12)]
        head.carve(curl, 0.22, 0.35, glow=1)
        head.carve([(d * 0.9, 22.3, 0), (d * 2.6, 21.7, 0), (d * 5.2, 22.2, 0), (d * 6.6, 21.2, 0)], 0.24, 0.35, glow=1)
        head.carve([(d * 1.2, 23.9, 0), (d * 2.6, 23.5, 0), (d * 4.4, 23.9, 0)], 0.2, 0.3, glow=1)
    head.carve([(-2.9, 9, 0), (-1.6, 8.35, 0), (0, 8.5, 0), (1.6, 8.35, 0), (2.9, 9, 0)], 0.32, 0.65, ink=0.85)
    head.carve([(0, 24.4, 0), (0.95, 22.8, 0), (0, 21.2, 0), (-0.95, 22.8, 0), (0, 24.4, 0)], 0.24, 0.35, glow=1)

    f = Form()
    f.merge(body)
    f.merge(head)
    for d in (-1, 1):
        antler(f, d)
        # Root hair pours over the shoulders and into the valley.
        for i in range(10):
            x, size = 3.4 + i * 0.7, spread(0.4, 1.15)
            wave = lambda reach: spread(-reach, reach)
            f.limb([(d * x * 0.7, 24.8 - i * 0.55, -1.6 - i * 0.2, size * 0.7), (d * (x + 4 + wave(0.6)), 22.6 - i * 0.6, -0.4 - i * 0.4, size),
                    (d * (x + 8.4 + i * 0.7 + wave(1)), 16 + wave(1.6), -0.6 - i * 0.2, size * 0.95), (d * (x + 10.4 + i * 1.3 + wave(2)), 8 + wave(1.5), 2.6, size * 0.9),
                    (d * (x + 10 + i * 1.9 + wave(2.4)), 0, 4.6 + wave(1), size), (d * (x + 13 + i * 2.2 + wave(3)), -13, 4, size * 1.2)], 1.3, 8, 0.2)
        for i in range(12):
            x, y = d * spread(9, 25), spread(13, 17.5)
            f.tuft((x, y - abs(x) * 0.12, spread(-4, 1)), 1.8, 18, 1.1, 0.1)
            f.raceme((x, y - 1.6 - abs(x) * 0.1, 1.5), spread(3, 7), 0.7)
    for i in range(9):
        f.tuft((-7 + i * 1.75, 25.1 - abs(i - 4) * 0.28, -0.4), 1.6, 16, 1, 0.15)
    f.finish("Guardian", 0.62, 9)


def whale():
    f = Form()
    rows, light = [], []
    for i in range(29):
        k = i / 28
        r = 2.5 * sin(pi * min(1, k * 1.22 + 0.055)) ** 0.62 if k < 0.42 else 2.5 * max(0, 1 - (k - 0.42) / 0.58) ** 1.25 + 0.16
        y = 0.9 * sin(k * 2.6 - 0.4) * k
        row = []
        for j in range(20):
            a = 2 * pi * j / 20
            pleat = 1 - 0.045 * (j % 2) if sin(a) < -0.2 and k < 0.55 else 1
            row.append(V((9 - k * 19, y + r * sin(a) * (0.86 if sin(a) > 0 else 1) * pleat, r * cos(a) * 0.95 * pleat)))
            light.append((0.85 * (j % 2) if sin(a) < -0.2 and k < 0.55 else 0) + 0.7 * exp(-(((sin(a) - 0.25) / 0.1) ** 2)) * (i % 2) * smooth(0.12, 0.3, k))
        rows.append(row)
    f.rings(rows, glow=light, sway=[0.2 * max(0, i / 28 - 0.3) ** 2 for i in range(29) for _ in range(20)])
    for d in (-1, 1):
        f.limb([(3.6, -0.9, d * 1.8, 0.6), (1.6, -1.9, d * 4.4, 0.5), (-1.6, -2.1, d * 7, 0.3), (-3.4, -1.7, d * 8, 0.03)], 0.8, 8, 0, sway=0.2)
        f.limb([(-9.4, 0.65, 0, 0.42), (-10.8, 1, d * 1.7, 0.4), (-12.6, 1.4, d * 3.8, 0.22), (-13.6, 1.5, d * 4.7, 0.03)], 0.6, 8, 0, sway=0.16)
    for i in range(16):
        x = 5 - i * 0.8
        f.tuft((x, 2 + 0.25 * sin(i), spread(-0.7, 0.7)), 0.75, 7, 0.65, 0.3, 0.1)
    f.finish("Whale", 0.4)


def bough(f, at, along, length, r, depth, leaves, crack, bend=0.32):
    """A limb that divides until it is thin enough to hold leaves."""
    at, along = V(at), along.normalized()
    mid = at + along * length * 0.5 + spin(length * 0.09)
    turn = (along + spin(bend) + V((0, 0.12, 0))).normalized()
    tip = mid + turn * length * 0.55
    f.limb([(*at, r), (*mid, r * 0.8), (*tip, r * 0.6)], max(0.9, r * 1.1), 6 + depth * 2, 0.17, crack=crack)
    if depth == 0:
        leaves(tip)
        return
    for i in range(2 + (depth > 1)):
        side = turn.cross(V((0, 0, 1))) * (1 if i % 2 else -1) * spread(0.45, 0.85) + V((0, spread(-0.1, 0.3), spread(-0.6, 0.6)))
        bough(f, tip - turn * r * 0.2, turn + side, length * spread(0.62, 0.8), r * 0.58, depth - 1, leaves, crack * 0.8, bend)


def world_tree():
    # Everything grew from this. The heart is on fire and it still stands.
    f = Form()
    for i in range(11):
        a = i * 2 * pi / 11
        front = sin(a)
        # Leave a tall opening in the front of the braid.
        x = cos(a) * 6.4
        if front > 0.75:
            x += 3.8 * (1 if cos(a) >= 0 else -1)
        z = front * 5
        foot = x * 2.7 + spread(-2, 2)
        f.limb([(foot * 1.7, -14, z * 2.4, 2), (foot * 1.1, -4, z * 2, 2.1), (x * 1.4, 2, z * 1.25, 2.4), (x * 0.95, 8, z, 2.5), (x * 0.82, 14, z * 0.8, 2.2), (x * 1.15, 19, z * 0.7, 1.7),
                (x * 2.1, 24, z * 0.8, 0.9), (x * 3 + spread(-1, 1), 28, z, 0.05)],
               1.3, 14, 0.16, crack=0.95)
    # The furnace behind the opening.
    f.ball((0, 7.5, -0.5), (4.4, 15, 2), 16, glow=1.0)

    def leaves(p):
        for _ in range(2):
            f.tuft(p + spin(2), 3.2, 14, 1.9, 1.0, 0.22, 0.7)

    # Boughs reach out low and wide, so the crown roofs the whole sky.
    for x, y, dx, dy, dz, length, r in ((-5, 16, -1.7, 0.5, 0.2, 16, 2), (5, 16, 1.7, 0.5, 0.1, 16, 2), (-3.4, 18, -0.9, 0.9, -0.3, 14, 1.9),
                                        (3.4, 18, 0.95, 0.9, 0.3, 14, 1.9), (0, 19, 0.05, 1.2, -0.1, 11, 1.8), (-6, 12, -1.9, 0.22, 0.4, 14, 1.4), (6, 13, 1.9, 0.2, 0.4, 14, 1.4)):
        # The middle bough starts behind the furnace, out of its light.
        bough(f, (x, y, 0 if x else -4), V((dx, dy, dz)), length, r, 3, leaves, 0.8)
    f.finish("WorldTree", 0.15, 9)


def snag():
    # A burnt giant. Embers still travel through its furrows.
    f = Form()
    f.limb([(-1, -14, 0, 3.2), (-0.4, -3, 0, 2.3), (0.5, 9, 0, 1.75), (-0.4, 20, 0, 1.3), (1.3, 29, 0, 0.7), (2.4, 34, 0, 0.05)], 1.2, 14, 0.18, crack=1)
    for i in range(6):
        a = i * pi / 3 + 0.4
        f.limb([(cos(a) * 0.9, 9 + i % 3, sin(a) * 0.9, 0.1), (cos(a) * 1.7, 2, sin(a) * 1.6, 0.9), (cos(a) * 3.4, -3, sin(a) * 3, 0.9), (cos(a) * 6.5, -12, sin(a) * 4, 0.8)], 1.5, 8, crack=0.5)

    def leaves(p):
        if rand.random() < 0.6:
            f.tuft(p, 1.3, 8, 1.1, 0.9, 0.3)

    for x, y, dx, dy, size in ((0.4, 12, 1.5, 0.7, 6), (0, 16, -1.4, 0.6, 6.5), (-0.3, 21, 1.2, 0.9, 5), (0.4, 25, -1, 0.9, 4)):
        bough(f, (x, y, 0), V((dx, dy, spread(-0.3, 0.3))), size, 0.72, 2, leaves, 0.7, 0.5)
    f.finish("Snag", 0.05)


bpy.ops.wm.read_factory_settings(use_empty=True)
builders = [mushroom, arch, lantern, cliff, island, gate, guardian, whale, world_tree, snag]
for build in builders:
    if not only or build.__name__ in only:
        rand.seed(build.__name__)
        build()
name = "vistas.glb" if not only else "vistas-part.glb"
bpy.ops.export_scene.gltf(filepath=str(ROOT / "public/assets/models" / name if not only else ROOT / "artifacts/vista" / name),
                          export_format="GLB", export_yup=True, export_apply=True, export_vertex_color="ACTIVE",
                          export_all_vertex_colors=True, export_materials="EXPORT")
