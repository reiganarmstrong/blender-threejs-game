"""Build the Unhaired: a bald king of burnished heartwood, his mantle, broken halo, hands and weapons.

Coordinates are X right, Y up, Z toward the camera, in metres, with his head around the origin.
Colours are linear. Alpha is how brightly a spot shines with his current power, except on
"Hand" (which finger bone a vertex follows) and "Roots" (how far along its root it is).
"""
import random
import sys
from math import atan2, cos, exp, pi, sin, sqrt
from pathlib import Path

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
import set_pieces as kit
from set_pieces import Part, mix, rgb, smooth, spline, through

INK, CHAR, BARK, LIT = "0E0716", "1D0F24", "3A1C2C", "8A4A45"
GOLD, PALE = "E8A23C", "FFE7A6"


def dent(x, y, cx, cy, rx, ry):
    return exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2)


# Cuts left where his crown was torn away. Each is a line of (x, y) on the face, or over the scalp.
def cracks(rand):
    lines = []

    def grow(p, a, length, width, depth):
        pts = [(*p, width)]
        n = max(3, int(length / 0.085))
        for i in range(n):
            a += rand.uniform(-0.55, 0.55)
            p = (p[0] + 0.085 * cos(a), p[1] + 0.085 * sin(a))
            pts.append((*p, width * (1 - (i + 1) / n) ** 0.8))
            if depth and i and rand.random() < 0.34:
                grow(p, a + rand.choice((-1, 1)) * rand.uniform(0.6, 1.1), length * rand.uniform(0.25, 0.45), width * 0.62, depth - 1)
        lines.append(pts)

    # Angles round the head (0 is the face) and height, so the lines wrap over the skull.
    for at, a, length, w in [((-0.5, 1.2), -1.75, 1.25, 0.05), ((0.62, 1.12), -1.35, 0.8, 0.042), ((0.1, 1.28), -1.2, 0.42, 0.03),
                             ((-0.82, -0.78), 1.35, 0.6, 0.036), ((0.95, -0.7), 1.9, 0.5, 0.034), ((1.7, 0.95), -1.5, 0.9, 0.04), ((-1.75, 0.9), -1.5, 0.95, 0.04)]:
        grow(at, a, length, w, 2)
    return lines


ROWS = [  # y, half width, half depth, depth offset
    (-1.2, 0.2, 0.22, 0.16), (-1.13, 0.46, 0.46, 0.15), (-1.0, 0.7, 0.68, 0.11), (-0.8, 0.9, 0.85, 0.07), (-0.5, 1.02, 0.97, 0.03),
    (-0.1, 1.09, 1.03, 0.0), (0.3, 1.12, 1.05, -0.02), (0.7, 1.07, 1.01, -0.05), (1.02, 0.91, 0.87, -0.07), (1.25, 0.66, 0.64, -0.08),
    (1.39, 0.38, 0.37, -0.09), (1.46, 0.02, 0.02, -0.09),
]


def skin(y, a):
    """A point on his head: height, and the angle round it from the middle of the face."""
    rx, rz, oz = (spline([(r[0], r[k]) for r in ROWS], y) for k in (1, 2, 3))
    x, z = rx * sin(a), rz * cos(a) + oz
    front = smooth(0.1, 0.75, cos(a))
    m = abs(x)
    z += front * (
        0.17 * dent(m, y, 0.42, 0.33, 0.34, 0.13)  # heavy brow
        + 0.07 * dent(m, y, 0.0, 0.3, 0.16, 0.12)
        - 0.2 * dent(m, y, 0.44, 0.03, 0.27, 0.19)  # eye sockets
        + 0.12 * dent(m, y, 0.62, -0.25, 0.26, 0.17)  # cheekbones
        - 0.05 * dent(m, y, 0.66, -0.56, 0.2, 0.2)
        + 0.16 * dent(x, y, 0, 0.1, 0.12, 0.22)  # bridge of the nose
        + 0.33 * dent(x, y, 0, -0.17, 0.15, 0.15)
        + 0.15 * dent(m, y, 0.17, -0.24, 0.085, 0.085)  # nostrils
        - 0.1 * dent(m, y, 0.1, -0.36, 0.05, 0.035)
        + 0.12 * dent(x, y, 0, -0.62, 0.42, 0.2)  # muzzle
        - 0.045 * dent(m, y, 0.42, -0.5, 0.05, 0.16)  # the line from nose to mouth
        + 0.17 * dent(x, y, 0, -0.98, 0.26, 0.13)  # chin
        - 0.05 * dent(x, y, 0, -0.99, 0.035, 0.08)
        - 0.014 * sin((y - 0.52) * 38 + 1.6 * x * x) * dent(x, y, 0, 0.66, 0.5, 0.17)  # a lifetime of raised brows
    )
    # A crest down the middle of the skull and a full jaw.
    if y > 0.55:
        k = smooth(0.55, 1.1, y) * exp(-((x / 0.2) ** 2))
        y += 0.03 * k
        z += 0.02 * k * cos(a)
    x *= 1 + 0.07 * dent(y, 0, -0.72, 0, 0.2, 1) * front - 0.04 * dent(y, 0, 0.32, 0, 0.16, 1) * front
    return Vector((x, y, z))


def head(rand):
    lines = cracks(rand)
    marks = [(skin(min(1.44, q[1]), q[0]), q[2]) for line in lines for q in line if q[2] > 0.01]
    part = Part("Head")
    ny, na = 104, 132
    heights = [spline([(0, -1.2), (0.12, -1.0), (0.5, 0.0), (0.72, 0.72), (0.88, 1.24), (0.96, 1.42), (1, 1.46)], j / ny) for j in range(ny + 1)]
    rows = []
    for y in heights:
        row = []
        for i in range(na):
            u = 2 * i / na - 1
            row.append(skin(y, pi * (0.62 * u + 0.38 * u**3)))  # more detail on the face
        rows.append(row)

    def paint(i, j, p):
        x, y, z = p
        a = atan2(x, z)
        m = abs(x)
        c = mix("6B3128", "A9573A", smooth(-0.9, 0.9, y))
        c = mix(c, "D08452", 0.5 * smooth(0.55, 1.3, y) * smooth(-0.2, 0.6, z))  # a well polished scalp
        # Growth rings under the varnish.
        c = mix(c, "4A1E26", 0.24 * smooth(0.35, 1, sin(17 * y + 5 * cos(2 * a) + 2.2 * sin(3 * a + y * 3))))
        if z > 0:
            c = mix(c, "2E1020", 0.72 * dent(m, y, 0.44, 0.05, 0.23, 0.17))
            c = mix(c, "D77D54", 0.42 * dent(m, y, 0.6, -0.24, 0.22, 0.12) + 0.4 * dent(x, y, 0, -0.17, 0.09, 0.09))
            c = mix(c, "1E0A17", 0.85 * dent(m, y, 0.1, -0.345, 0.05, 0.032))
            c = mix(c, "421B22", 0.5 * dent(m, y, 0.42, -0.5, 0.05, 0.17) + 0.45 * dent(x, y, 0, -0.84, 0.3, 0.05))
        # Fire has crept up his neck and jaw and left them black.
        burn = smooth(-0.42, -0.95, y + 0.16 * sin(5 * a) + 0.1 * sin(11 * a + 2) + 0.24 * smooth(0.9, 0, abs(a)))
        c = mix(c, CHAR, max(0.93 * burn, 0.8 * smooth(0.1, -0.9, z)))
        near = min(((p - q).length - w for q, w in marks), default=1)
        c = mix(c, "2A0E1C", 0.75 * smooth(0.1, 0.0, near))
        return (*c, 0.5 * smooth(0.24, 0.0, near))

    part.grid(rows, paint, True, True)
    seams = Part("Inlay")
    for line in lines:
        ribs = []
        for k, (a, y, w) in enumerate(line):
            y = min(1.43, y)
            before, after = line[max(0, k - 1)], line[min(len(line) - 1, k + 1)]
            p = skin(y, a)
            along = (skin(min(1.43, after[1]), after[0]) - skin(min(1.43, before[1]), before[0])).normalized()
            out = Vector((p.x, 0.35 * p.y, p.z)).normalized()
            side = along.cross(out).normalized()
            w = max(0.003, w) * (1 + 0.35 * sin(k * 2.3))
            ribs.append([p + side * w - out * 0.012, p + out * 0.016, p - side * w - out * 0.012])
        seams.grid(ribs, lambda i, j, p: (*mix("7A3A1C", PALE, 1 if j == 1 else 0.2), 1 if j == 1 else 0.55))
    for s in (-1, 1):
        ear(part, s)


def ear(part, s):
    rows = []
    for i in range(13):
        a = pi * (0.02 + 0.96 * i / 12)
        rows.append([(s * (1.1 + 0.07 * sin(a) * cos(b) + 0.05 * sin(a) * sin(b)), 0.29 * cos(a) - 0.08, 0.19 * sin(a) * sin(b) - 0.02) for b in (2 * pi * j / 16 for j in range(16))])
    part.grid(rows, lambda i, j, p: (*mix("7A392C", "4A1E26", 0.6 * (i > 8)), 0), True, True)
    part.tube([(s * 1.13, -0.25, 0.03, 0.05), (s * 1.17, -0.1, 0.17, 0.05), (s * 1.18, 0.12, 0.15, 0.055), (s * 1.15, 0.24, 0.0, 0.05), (s * 1.12, 0.12, -0.14, 0.03)], "7A392C", "B8653F", 8)


def features(rand):
    # A hoop in each ear. From one hangs a little golden comb, which nobody has dared to mention.
    for s in (-1, 1):
        hoop = Part("Earring" + str(s), (s * 1.15, -0.33, 0.04))
        pts = [(0.17 * sin(a), -0.17 + 0.17 * cos(a), 0, 0.032 + 0.012 * sin(a / 2)) for a in (2 * pi * i / 20 for i in range(21))]
        hoop.tube(pts, "8A4B14", PALE, 8, glow=0.12, steps=1)
        if s < 0:
            hoop.tube([(-0.13, -0.42, 0, 0.032), (0, -0.4, 0, 0.042), (0.13, -0.42, 0, 0.032)], "A8621C", PALE, 6, glow=0.12, steps=2)
            for k in range(5):
                x = -0.12 + 0.06 * k
                hoop.tube([(x, -0.42, 0, 0.02), (x, -0.62 - 0.02 * (k % 2), 0, 0.008)], "A8621C", PALE, 5, glow=0.1, steps=1)
        else:
            hoop.petal((0, -0.33, 0), (0, -0.3, 0), (0, 0, 1), 0.07, GOLD, PALE, (0.1, 0.5), 0.3)
    eye = Part("Eye")
    rows = []
    for i in range(17):
        a = pi * (0.004 + 0.992 * i / 16)
        rows.append([(sin(a) * cos(b), sin(a) * sin(b), cos(a)) for b in (2 * pi * j / 28 for j in range(28))])
    eye.grid(rows, (*rgb("FFF1D6"), 0), True, True)
    # An eyelid is a half shell that turns about the eye. It carries a dark lash line on its edge.
    lid = Part("Lid")
    rows = []
    for i in range(12):
        a = pi * 0.5 * i / 11
        rows.append([(1.08 * cos(b), 1.08 * sin(b) * cos(a), 1.08 * sin(b) * sin(a)) for b in (pi * j / 20 for j in range(21))])
    rows.append([(p[0] * 1.03, -0.07 * sin(pi * j / 20), p[2] * 1.05) for j, p in enumerate(rows[-1])])
    lid.grid(rows, lambda i, j, p: (*mix("8A4331", "2A0D18", smooth(8.5, 11, i)), 0))
    # Brows of burnt bark, thick in the middle, frayed at the end.
    brow = Part("Brow")
    for k in range(4):
        o = k - 1.5
        pts = [(-0.36, -0.035 * abs(o) + 0.02 * o, 0.0, 0.035), (-0.2, 0.024 * o + 0.03, 0.035, 0.066), (0.06, 0.034 * o + 0.07, 0.02, 0.062),
               (0.28, 0.05 * o + 0.05, -0.06, 0.045), (0.46 - 0.05 * k, 0.07 * o - 0.01, -0.19, 0.002)]
        brow.tube(pts, INK, "4A2434", 7, flute=0.14, steps=4)


def mantle(rand):
    """A collar of split, burnt boards round the back and sides, low under the chin."""
    part = Part("Mantle", (0, -0.95, -0.16))

    def slab(a, reach, height, width, back, inset=0.0):
        # `a` runs round him from the front. The board leaves the throat, then flares upward.
        out = Vector((sin(a), 0, cos(a)))
        side = Vector((cos(a), 0, -sin(a)))
        root = out * (0.62 - inset) + Vector((0, -0.1 - back, 0))
        lean = rand.uniform(-0.12, 0.12)
        rows = []
        n = 14
        jag = [rand.uniform(0.72, 1.12) for _ in range(7)]
        for i in range(n + 1):
            u = i / n
            mid = root + out * (reach * sin(pi * 0.5 * u) ** 0.8) + Vector((0, height * (0.12 * u + 0.88 * u**2.1), 0)) + side * (lean * u * u * reach)
            w = width * (0.6 + 0.6 * sin(pi * min(1, u * 0.95 + 0.08)) - 0.55 * u**2.2)
            thick = 0.075 * (1 - 0.65 * u)
            normal = Vector((-out.x * height, reach, -out.z * height)).normalized()
            row = []
            for j in range(7):
                k = j / 3 - 1
                # Each grain of the board ends at its own height, so the tip is splintered.
                tooth = max(0, u - 0.8) / 0.2 * (jag[j] - 1) * 0.42
                row.append(mid + side * (w * k) + normal * (-thick * (0.35 + 0.8 * k * k) + 0.03 * sin(j * 2.6 + a * 7)) + (out * 0.4 + Vector((0, 1, 0))) * tooth)
            for j in reversed(range(1, 6)):
                row.append(row[j] - normal * thick * 1.7)
            rows.append(row)
        tone = rand.uniform(-0.12, 0.12)

        def paint(i, j, p):
            u = i / n
            inner = j < 7
            c = mix(BARK, INK, 0.5 * (j % 2) + 0.25 * (not inner) + tone)
            c = mix(c, LIT, (0.55 if inner else 0.25) * smooth(0.35, 0.0, u) * (j % 2 == 0))
            # The very edge is still smouldering.
            hot = smooth(0.86, 1.0, u)
            vein = 0.7 * (j in (2, 4) and inner) * smooth(0.0, 0.3, u) * (0.5 + 0.5 * sin(u * 17 + a * 5))
            return (*mix(c, PALE, max(0.8 * hot, vein * 0.55)), max(hot, vein))

        part.grid(rows, paint, True, True)

    for i in range(9):
        a = pi * (0.3 + 1.4 * i / 8)
        side = sin(a) ** 2
        slab(a, 0.98 + 0.42 * side + rand.uniform(-0.05, 0.05), 1.35 + 0.8 * (1 - side) + rand.uniform(-0.14, 0.14), 0.36, 0)
    for i in range(8):
        a = pi * (0.36 + 1.28 * i / 7)
        slab(a, 1.3 + rand.uniform(-0.08, 0.08), 0.8 + rand.uniform(-0.1, 0.12), 0.3, 0.1)
    for i in range(6):
        a = -0.85 + 1.7 * i / 5
        slab(a, 0.4 + 0.1 * abs(a), 0.2 + 0.36 * abs(a) ** 1.4, 0.23, 0.12)
    # The clasp: a knot of gold root with the power burning in it.
    part.blob((0, -0.06, 1.0), (0.15, 0.17, 0.09), GOLD, "FFF6D8", 1, 14)
    for k in range(6):
        a = k * pi / 3
        part.tube([(0.13 * cos(a), -0.06 + 0.15 * sin(a), 1.03, 0.03), (0.27 * cos(a + 0.4), -0.05 + 0.23 * sin(a + 0.4), 0.98, 0.03), (0.44 * cos(a + 0.7), -0.03 + 0.24 * sin(a + 0.7), 0.8, 0.002)], "7A3F14", PALE, 6, glow=0.08, steps=4)


def roots(rand):
    """The roots he tore free, trailing from the collar. The runtime sways them and lets them turn to smoke."""
    part = Part("Roots", (0, -1.05, -0.05))
    for i in range(22):
        a = 2 * pi * i / 22 + rand.uniform(-0.1, 0.1)
        out = Vector((sin(a), 0, cos(a)))
        length = rand.uniform(0.9, 1.75) * (1 - 0.25 * max(0, cos(a)))
        turn = rand.uniform(-0.6, 0.6)
        side = Vector((cos(a), 0, -sin(a)))
        r = rand.uniform(0.06, 0.12)
        pts = through([(*(out * 0.55), r), (*(out * 0.82 + Vector((0, -length * 0.22, 0))), r * 1.15), (*(out * (0.8 + 0.1 * turn) + side * turn * 0.25 + Vector((0, -length * 0.6, 0))), r * 0.7),
                       (*(out * (0.62 + 0.2 * turn) + side * turn * 0.55 + Vector((0, -length, 0))), 0.002)], 7)
        start = len(part.colors)
        part.tube(pts, INK, "5A2C3C", 7, flute=0.13, steps=1)
        n = len(pts)
        for v in range(start, len(part.colors)):
            part.colors[v] = (*part.colors[v][:3], ((v - start) // 7) / (n - 1))


def halo(rand):
    """What is left of his crown: a ring of thorned, gilded branches, broken open below."""
    part = Part("Halo", (0, 0.12, -0.95))
    spans = [(-0.62, 0.1), (0.2, 0.82), (0.93, 1.42), (1.53, 2.16), (2.27, 2.98), (3.08, 3.72)]
    for b, e in spans:
        n = 9
        for strand in range(3):
            pts = []
            for i in range(n):
                u = i / (n - 1)
                a = b + (e - b) * u
                tw = strand * 2.1 + a * 6
                r = 2.02 + 0.075 * cos(tw)
                w = 0.075 * (0.25 + sin(pi * (0.08 + 0.84 * u)) ** 0.6)
                pts.append((r * cos(a), r * sin(a), 0.075 * sin(tw), w))
            gilt = strand == 0
            part.tube(pts, "8A4A16" if gilt else INK, PALE if gilt else "5A2F42", 7, glow=0.4 if gilt else 0, flute=0 if gilt else 0.12, steps=3)
        for k in range(3):
            a = b + (e - b) * (0.2 + 0.3 * k)
            long = (0.62 if k == 1 else 0.34) * rand.uniform(0.85, 1.15)
            d = Vector((cos(a), sin(a), 0))
            t = Vector((-sin(a), cos(a), 0)) * rand.uniform(-0.12, 0.12)
            at = d * 2.03
            part.tube([(*(at - d * 0.05), 0.085), (*(at + d * long * 0.45 + t * 0.6), 0.06), (*(at + d * long + t * 2), 0.002)], INK, "6A3548", 6, flute=0.1, steps=4, tip=GOLD)
            part.tube([(*(at + d * 0.06 + t.normalized() * 0.03 + Vector((0, 0, 0.07))), 0.022), (*(at + d * long * 0.7 + t + Vector((0, 0, 0.05))), 0.003)], GOLD, "FFF6D8", 5, glow=1, steps=2)


# Finger bones: (name, parent, place), in the hand's own space. Wrist at the origin, fingers up, palm to +Z, thumb to +X.
FINGERS = [(-0.36, 0.72, -0.17, (0.38, 0.3, 0.32)), (-0.125, 0.83, -0.05, (0.46, 0.36, 0.38)), (0.125, 0.82, 0.05, (0.45, 0.35, 0.38)), (0.35, 0.7, 0.19, (0.38, 0.29, 0.34))]
THUMB = (0.42, 0.24, -0.85, (0.32, 0.33, 0.34))


def hand(rand):
    part = Part("Hand")
    bones = [("Palm", None, Vector((0, 0, 0)))]
    glow = [0.0]

    def keyed(bone, build):
        start = len(part.colors)
        build()
        for v in range(start, len(part.colors)):
            *c, a = part.colors[v]
            part.colors[v] = (*c, (bone * 2 + (1.5 if a > 0.5 else 0.5)) / 40)

    def palm():
        rows = []
        for i in range(15):
            u = i / 14
            y = -0.34 + 1.16 * u
            w = spline([(0, 0.15), (0.28, 0.2), (0.45, 0.36), (0.75, 0.47), (1, 0.4)], u)
            d = spline([(0, 0.12), (0.35, 0.16), (0.7, 0.18), (1, 0.12)], u)
            rows.append([(w * cos(a) * (1 + 0.05 * sin(4 * a + u * 5)), y, d * sin(a) - 0.05 * sin(pi * u) * (sin(a) > 0)) for a in (2 * pi * j / 20 for j in range(20))])
        part.grid(rows, lambda i, j, p: (*mix(mix(INK, "4E2536", 0.4 + 0.4 * sin(j * 2.4 + i * 0.5)), "7A3E44", 0.5 * smooth(0.0, 0.2, p[2])), 0), True, True)
        # Overlapping plates of bark over the back of the hand, glowing between.
        for k in range(5):
            x = -0.33 + 0.165 * k
            for m in range(3):
                y = 0.72 - 0.3 * m - 0.05 * abs(k - 2)
                part.petal((x * (1 - 0.18 * m), y - 0.24, -0.15), (x * 0.1, 0.36, -0.05), (0, 0, -1), 0.105, INK, LIT if m == 0 else "5E3040", (0, 0), 0.5, 0.1, 5, 0.7)
        for k in range(4):
            x = -0.25 + 0.165 * k
            part.tube([(x, 0.7, -0.15, 0.022), (x * 0.8, 0.35, -0.17, 0.028), (x * 0.4, -0.12, -0.12, 0.012)], GOLD, "FFF6D8", 5, glow=1, steps=4)
        # A sigil of the eclipse in the palm.
        part.tube([(0.15 * cos(a), 0.36 + 0.15 * sin(a), 0.115, 0.016) for a in (0.5 + 5.2 * i / 18 for i in range(19))], GOLD, "FFF6D8", 5, glow=1, steps=1)

    keyed(0, palm)

    def finger(name, at, lean, lengths, r0, depth):
        parent = 0
        base = Vector(at)
        along = Vector((sin(lean), cos(lean), 0))
        side = Vector((cos(lean), -sin(lean), 0))
        for j, length in enumerate(lengths):
            index = len(bones)
            bones.append((f"{name}{j}", parent, base.copy()))
            parent = index
            r = r0 * (1 - 0.2 * j)

            def segment():
                part.blob(base, (r * 0.86,) * 3, GOLD, PALE, 1, 10)
                if j < len(lengths) - 1:
                    for k in range(3):  # split plates round each bone of the finger
                        a = k * 2.1 + 0.5
                        o = (side * cos(a) + Vector((0, 0, 1)) * sin(a)) * r * 0.36
                        part.tube([(*(base + along * 0.01 + o), r * 0.68), (*(base + along * length * 0.28 + o * 1.05), r * 0.74), (*(base + along * length * 0.7 + o * 0.7), r * 0.52), (*(base + along * length * 0.98 + o), r * 0.6)],
                                  INK, ("7A3E44", "5A2C3C", "3E1E30")[k], 7, flute=0.1, steps=4)
                else:
                    c = Vector((0, 0, 1))
                    part.tube([(*(base + along * 0.02), r * 0.85), (*(base + along * length * 0.4 - c * 0.035), r * 0.88), (*(base + along * length * 0.8 + c * 0.03), r * 0.42), (*(base + along * length * 1.25 + c * 0.13), 0.002)],
                              INK, "7A3E44", 8, flute=0.07, steps=5, tip="C98A5A")

            keyed(index, segment)
            base = base + along * length

    for k, (x, y, lean, lengths) in enumerate(FINGERS):
        finger(f"Finger{k}_", (x, y, 0), lean, lengths, 0.105, 0)
    finger("Thumb", (THUMB[0], THUMB[1], 0.04), -THUMB[2], THUMB[3], 0.125, 0)
    # Empty nodes hand the joints to the runtime.
    joints = []
    for i, (name, parent, at) in enumerate(bones):
        joints.append((name, parent, at))
    return joints


def crystal(part, root, tip, r, dark, light, glow, n=6, belly=0.3):
    root, tip = Vector(root), Vector(tip)
    along = (tip - root).normalized()
    side = along.cross(Vector((0, 0, 1)) if abs(along.z) < 0.9 else Vector((1, 0, 0))).normalized()
    up = side.cross(along)
    rows = [[root.lerp(tip, u) + (side * cos(a) + up * sin(a)) * r * w for a in (2 * pi * j / n for j in range(n))] for u, w in ((0, 0.5), (belly, 1), (0.72, 0.62), (1, 0.01))]
    part.grid(rows, lambda i, j, p: (*mix(dark, light, (i / 3 + 0.5 * (j % 2)) / 1.4), glow * (0.3 + 0.7 * i / 3)), True, True)


def zag(part, points, width, dark, light, glow):
    """A blade of lightning with a raised spine."""
    pts = [Vector(p) for p in points]
    rows = []
    for i, p in enumerate(pts):
        along = (pts[min(i + 1, len(pts) - 1)] - pts[max(0, i - 1)]).normalized()
        side = along.cross(Vector((0, 0, 1))).normalized()
        w = width * (0.35 + 0.65 * sin(pi * min(0.999, (i + 0.35) / len(pts)))) * (i < len(pts) - 1) + 0.002
        rows.append([p - side * w, p + Vector((0, 0, w * 0.6)), p + side * w, p - Vector((0, 0, w * 0.6))])
    part.grid(rows, lambda i, j, p: (*mix(dark, light, 1 if j in (1, 3) else 0.1), glow), True, True)


def regalia(rand):
    """What each power grows out of his mantle and halo. Alpha runs from root to tip."""
    collar = [(pi * (0.27 + 1.46 * i / 12)) for i in range(13)]

    def rim(a, lift=0.0):
        side = sin(a) ** 2
        r = 1.5 + 0.5 * side
        return Vector((r * sin(a), 0.36 + 0.6 * (1 - side) + lift, r * cos(a) - 0.16)), Vector((sin(a), 0, cos(a)))

    def fade(part, start, n):
        for v in range(start, len(part.colors)):
            part.colors[v] = (*part.colors[v][:3], min(1, ((v - start) // n) * n / max(1, len(part.colors) - start - n)))

    fire = Part("RegaliaEmber")
    for i, a in enumerate(collar):
        for k in range(2):
            at, out = rim(a + 0.1 * k, -0.35 - 0.12 * k)
            h = rand.uniform(0.85, 1.45) * (0.75 + 0.35 * (k == 0))
            turn = rand.uniform(-0.25, 0.25)
            side = Vector((out.z, 0, -out.x))
            start = len(fire.colors)
            fire.tube([(*(at - out * 0.1), 0.1), (*(at + out * 0.12 + Vector((0, h * 0.35, 0)) + side * turn), 0.115), (*(at + out * 0.02 + Vector((0, h * 0.7, 0)) - side * turn), 0.06), (*(at + out * 0.14 + Vector((0, h, 0))), 0.002)],
                      "FF5A14", "FFC04A", 8, steps=5)
            fade(fire, start, 8)
    for i in range(12):
        a = -0.45 + 4.1 * i / 11
        d = Vector((cos(a), sin(a), 0))
        start = len(fire.colors)
        at = d * 2.0 + Vector((0, 0.12, -0.95))
        h = rand.uniform(0.5, 0.85)
        fire.tube([(*at, 0.12), (*(at + d * h * 0.3 + Vector((0, h * 0.3, 0))), 0.12), (*(at + d * h * 0.4 + Vector((0, h * 0.95, 0))), 0.002)], "FF5A14", "FFC04A", 7, steps=5)
        fade(fire, start, 7)

    ice = Part("RegaliaFrost")
    for i, a in enumerate(collar):
        at, out = rim(a, -0.42)
        for k in range(3):
            side = Vector((out.z, 0, -out.x)) * (k - 1) * 0.42
            h = (0.98 if k == 1 else 0.55) * rand.uniform(0.75, 1.2)
            crystal(ice, at - out * 0.1 + side * 0.4, at + out * h * 0.42 + side + Vector((0, h, 0)), 0.13 if k == 1 else 0.09, "2A78D8", "F0FFFF", 1)
    for i in range(11):
        a = -0.5 + 4.2 * i / 10
        d = Vector((cos(a), sin(a), 0))
        at = d * 1.95 + Vector((0, 0.12, -0.95))
        crystal(ice, at, at + d * rand.uniform(0.45, 0.95), 0.12, "2A78D8", "F0FFFF", 1)
        t = Vector((-sin(a), cos(a), 0)) * 0.22
        crystal(ice, at + t * 0.4, at + t + d * 0.42, 0.07, "2A78D8", "F0FFFF", 1)
    for i in range(9):  # a beard of icicles under the collar
        a = -1.0 + 2.0 * i / 8
        at = Vector((0.98 * sin(a), -1.14, 0.98 * cos(a)))
        crystal(ice, at, at + Vector((0.1 * sin(a), -rand.uniform(0.3, 0.62), 0.08)), 0.075, "3C8CE0", "F0FFFF", 1)

    storm = Part("RegaliaVolt")
    for i in range(0, 13, 1):
        at, out = rim(collar[i], -0.3)
        side = Vector((out.z, 0, -out.x))
        h = rand.uniform(0.8, 1.35) if i % 2 == 0 else rand.uniform(0.45, 0.7)
        pts = [at]
        for k, (u, w) in enumerate([(0.3, 0.16), (0.27, -0.05), (0.62, 0.13), (0.58, -0.08), (1, 0.05)]):
            pts.append(at + out * u * h * 0.55 + Vector((0, u * h, 0)) + side * w * (1 if i % 4 < 2 else -1))
        zag(storm, pts, 0.105, "FF9E0A" if i % 2 == 0 else "8A4DFF", "FFFBD0", 1)
    for i in range(7):
        a = -0.35 + 3.85 * i / 6
        d, t = Vector((cos(a), sin(a), 0)), Vector((-sin(a), cos(a), 0))
        at = d * 1.95 + Vector((0, 0.12, -0.92))
        zag(storm, [at, at + d * 0.3 + t * 0.14, at + d * 0.26 - t * 0.03, at + d * 0.62 + t * 0.09, at + d * 0.58 - t * 0.05, at + d * 1.0], 0.09, "FFAE10", "FFFBD0", 1)

    night = Part("RegaliaDark")
    for i, a in enumerate(collar):
        at, out = rim(a, -0.5)
        side = Vector((out.z, 0, -out.x)) * (1 if i % 2 else -1)
        h = rand.uniform(1.0, 1.6)
        start = len(night.colors)
        night.tube([(*(at - out * 0.1), 0.12), (*(at + out * 0.34 + Vector((0, h * 0.4, 0))), 0.11), (*(at + out * 0.2 + side * 0.22 + Vector((0, h * 0.82, 0))), 0.06), (*(at - out * 0.1 + side * 0.46 + Vector((0, h * 0.86, 0))), 0.002)],
                   "05020C", "2A1648", 8, steps=6, tip="B48CFF")
        fade(night, start, 8)
    for i in range(10):
        a = -0.45 + 4.1 * i / 9
        d, t = Vector((cos(a), sin(a), 0)), Vector((-sin(a), cos(a), 0)) * (1 if i % 2 else -1)
        at = d * 1.98 + Vector((0, 0.12, -0.95))
        start = len(night.colors)
        night.tube([(*at, 0.11), (*(at + d * 0.45 + t * 0.05), 0.085), (*(at + d * 0.75 + t * 0.3), 0.04), (*(at + d * 0.62 + t * 0.52), 0.002)], "05020C", "2A1648", 8, steps=6, tip="B48CFF")
        fade(night, start, 8)


def weapons(rand):
    """His ring: a coal, a crystal, a fork of lightning and a claw of night. Point up, one unit tall each way."""
    coal = Part("ShardEmber")
    rows = []
    for u, w in ((-1, 0.02), (-0.62, 0.42), (-0.2, 0.5), (0.25, 0.4), (0.62, 0.2), (1, 0.01)):
        rows.append([(w * (1 + 0.28 * sin(j * 2.6 + u * 4)) * cos(a), u + 0.08 * sin(j * 1.9), w * sin(a)) for j, a in enumerate(2 * pi * j / 7 for j in range(7))])
    coal.grid(rows, lambda i, j, p: (*mix("FF7A1C", "FFF6D0", 0.75 if (i + j) % 2 else 0.35), 1), True, True)
    ice = Part("ShardFrost")
    crystal(ice, (0, -1, 0), (0, 1, 0), 0.42, "8CE4FF", "FFFFFF", 1, 6, 0.42)
    for s in (-1, 1):
        crystal(ice, (s * 0.12, -0.55, 0), (s * 0.55, 0.35, 0), 0.17, "8CE4FF", "FFFFFF", 1, 5)
    bolt = Part("ShardVolt")
    zag(bolt, [(0.2, -1, 0), (-0.12, -0.3, 0), (0.2, -0.24, 0), (-0.18, 0.3, 0), (0.16, 0.34, 0), (0.0, 1.05, 0)], 0.36, "FFC21E", "FFFFF0", 1)
    claw = Part("ShardDark")
    claw.tube([(-0.2, -0.95, 0, 0.03), (0.2, -0.55, 0, 0.27), (0.34, 0.0, 0, 0.33), (0.16, 0.56, 0, 0.2), (-0.22, 1, 0, 0.005)], "B79CFF", "F6EEFF", 8, glow=1, steps=3)
    spear = Part("Icicle")  # hangs point down from the origin
    for x, z, h, r in ((0, 0, 1.0, 0.17), (0.13, 0.05, 0.55, 0.1), (-0.13, 0.03, 0.62, 0.1), (0.05, -0.12, 0.42, 0.09)):
        rows = [[(x + r * w * cos(a) * (1 + 0.12 * sin(3 * a)), -h * u, z + r * w * sin(a)) for a in (2 * pi * j / 7 for j in range(7))] for u, w in ((0, 1.25), (0.12, 1), (0.34, 0.74), (0.62, 0.46), (0.85, 0.2), (1, 0.01))]
        spear.grid(rows, lambda i, j, p: (*mix("4FB4F5", "FFFFFF", i / 5 * 0.7 + 0.3 * (j % 2)), 0.35 + 0.5 * i / 5), True, True)
    thorn = Part("Thorn")  # a hooked root of night, one unit tall, with barbs
    thorn.tube([(0, -0.12, 0, 0.16), (0.07, 0.2, 0, 0.14), (0.05, 0.58, 0, 0.085), (-0.06, 0.86, 0, 0.04), (-0.2, 1.02, 0, 0.001)], "08040F", "3A2060", 8, flute=0.12, steps=6, tip="B08CFF")
    for x, y, s, h in ((0.07, 0.26, 1, 0.2), (0.05, 0.48, -1, 0.18), (0.0, 0.68, 1, 0.13)):
        thorn.tube([(x, y, 0, 0.055), (x + s * h * 0.7, y + 0.03, 0.02, 0.03), (x + s * h, y + h * 0.75, 0.03, 0.001)], "08040F", "3A2060", 6, steps=4, tip="D8C2FF")


def aftermath(rand):
    """What grows on him in the end, and the leaves he rests on."""
    sprout = Part("Sprout")  # one unit tall
    sprout.tube([(0, -0.08, 0, 0.05), (0.05, 0.25, 0, 0.038), (-0.02, 0.6, 0.01, 0.032), (0.03, 0.8, 0.02, 0.028)], "3E8F3A", "B7F26B", 8, glow=0.2, steps=5)
    for s, y, l in ((-1, 0.28, 0.44), (1, 0.42, 0.36)):
        sprout.petal((0.02, y, 0), (s * l, l * 0.5, 0.05), (0, 1, 0), 0.13, "4FB040", "C9FF7E", (0.15, 0.35), 0.3, -0.35, 7)
    sprout.flower((0.03, 0.82, 0.03), (0.05, 0.35, 1), 0.27, "FF8FC0", "FFE6F2", "FFD84A", 6, 0.5, 0.3, 0.3)
    nest = Part("Nest")
    for ring, (count, r, l) in enumerate(((15, 0.52, 0.62), (12, 0.36, 0.5))):
        for i in range(count):
            a = 2 * pi * i / count + ring * 0.2
            out = Vector((sin(a), 0, cos(a)))
            nest.petal(out * r + Vector((0, -0.02 + 0.06 * ring, 0)), out * l + Vector((0, 0.16 + 0.1 * ring + rand.uniform(-0.05, 0.05), 0)), (0, 1, 0), 0.17, "2C6E46", ("8FD46A", "C8E878", "F0C46A")[i % 3], (0, 0.12), 0.35, -0.25, 6)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    joints = None
    for make in (head, features, mantle, roots, halo, hand, regalia, weapons, aftermath):
        joints = make(random.Random(7)) or joints
    nodes = {}
    for part in kit.parts:
        part.finish(nodes)
        print(part.name, len(part.verts))
    empties = []
    for name, parent, at in joints:
        node = bpy.data.objects.new("Joint" + name, None)
        bpy.context.collection.objects.link(node)
        above = joints[parent][2] if parent is not None else Vector((0, 0, 0))
        node.parent = empties[parent] if parent is not None else None
        d = at - above
        node.location = (d.x, -d.z, d.y)
        empties.append(node)
    bpy.ops.export_scene.gltf(
        filepath=str(Path(__file__).resolve().parents[2] / "public/assets/models/unhaired.glb"),
        export_format="GLB", export_yup=True, export_apply=True,
        export_vertex_color="ACTIVE", export_all_vertex_colors=True,
    )
