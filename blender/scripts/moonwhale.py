"""The moonwhale. An ancient swimmer of the night air with a garden on her back.

Her spine crosses the origin. Between x = -4.5 and 4.5 the ridge follows relief() in
level.ts exactly, because that is the ground the girl and her hound walk on.
"""
from math import asin, cos, exp, pi, sin

from mathutils import Vector, noise

TOP_TAIL = [(-13.6, -3.02), (-12, -2.9), (-10, -2.5), (-8, -1.87), (-6.2, -1.17), (-4.5, -0.7), (-3, -0.35)]
TOP_HEAD = [(3, -0.35), (4.5, -0.7), (6.4, -1.2), (8.4, -1.78), (10.4, -2.44), (11.9, -3.05), (12.7, -3.55), (13, -3.95)]
BELLY = [(-13.6, -3.28), (-12, -3.4), (-9, -3.8), (-6, -4.4), (-3, -5.1), (0, -5.75), (3, -6.1), (6, -6.1), (9, -5.72), (11, -5.25), (12.3, -4.7), (12.85, -4.3), (13, -4.05)]
WIDTH = [(-13.6, 0.24), (-11, 0.46), (-8, 1.12), (-5, 1.95), (-2, 2.7), (2, 3.15), (6, 3.0), (9, 2.45), (11, 1.75), (12.3, 1.05), (12.85, 0.5), (13, 0.12)]
MOUTH = [(7.9, -3.62), (8.4, -3.98), (9.3, -4.26), (10.5, -4.32), (11.7, -4.2), (12.6, -4.05), (13, -4.0)]
EYE = (7.75, -3.02)


def build(kit, rand):
    Part, mix, smooth, spline, through = kit.Part, kit.mix, kit.smooth, kit.spline, kit.through

    def ridge(x):
        if abs(x) <= 4.5:
            return 0.7 * (cos(pi * x / 9) - 1)
        return spline(TOP_HEAD if x > 0 else TOP_TAIL, x)

    def hide(x, a):
        """A point on her skin. The angle runs from the ridge (0) over the near flank to the belly (pi)."""
        top, low, w = ridge(x), spline(BELLY, x), spline(WIDTH, x)
        mid = top - (top - low) * 0.47
        c, s = cos(a), sin(a)
        y = mid + (top - mid if c > 0 else mid - low) * (abs(c) ** 0.88) * (1 if c > 0 else -1)
        z = w * abs(s) ** 0.88 * (1 if s > 0 else -1)
        if x > 7.85:
            # The upper jaw rests in a wider lower lip.
            d = y - spline(MOUTH, x)
            k = smooth(7.85, 9.3, x)
            z *= 1 + k * (0.075 * smooth(0.05, -0.12, d) * smooth(-1.5, -0.1, d) - 0.085 * exp(-((d / 0.07) ** 2)))
        # A gentle brow over the eye.
        e = ((x - EYE[0]) / 0.75) ** 2 + ((y - EYE[1] - 0.1) / 0.42) ** 2
        z *= 1 + 0.06 * exp(-e)
        return Vector((x, y, z))

    def out(x, a):
        n = (hide(x + 0.05, a) - hide(x - 0.05, a)).cross(hide(x, a + 0.02) - hide(x, a - 0.02)).normalized()
        p = hide(x, a)
        return n if n.dot(p - Vector((x, ridge(x) - 2.4, 0))) > 0 else -n

    def pleat(x, a):
        b = abs(a if a <= pi else a - 2 * pi)
        return smooth(1.86, 2.1, b) * smooth(-2.6, 0.8, x) * (1 - smooth(11.9, 12.7, x)), cos(b * 31)

    def moss(x, a):
        b = abs(a if a <= pi else a - 2 * pi)
        edge = 0.93 + 0.32 * noise.noise(Vector((x * 0.9, a * 3, 2))) + 0.17 * noise.noise(Vector((x * 3, a * 7, 5)))
        return smooth(edge + 0.13, edge - 0.1, b) * smooth(-7.6, -5.4, x) * (1 - smooth(5.3, 7.4, x + 0.6 * noise.noise(Vector((0, a * 5, 1)))))

    skin = Part("Whale")
    # Close columns under the throat hold the pleats.
    angles = [pi * i / 44 * 1.75 / 3.1416 for i in range(-44, 45)]
    throat = [1.75 + (2 * pi - 3.5) * i / 112 for i in range(1, 112)]
    angles = [a % (2 * pi) for a in angles] + throat
    angles.sort()
    xs = [-13.6 + 0.16 * i for i in range(129)] + [7.0 + 0.105 * i for i in range(1, 57)] + [12.94, 12.98, 13]
    tones = {}

    def paint(i, j, p):
        return tones[i, j]

    rows = []
    for i, x in enumerate(xs):
        row = []
        for j, a in enumerate(angles):
            p, n = hide(x, a), out(x, a)
            amount, wave = pleat(x, a)
            grown = moss(x, a)
            p += n * amount * 0.048 * wave
            if abs(p.z) > 0.6:
                p += n * grown * (0.07 + 0.08 * noise.noise(p * 2.7))
            top, low = ridge(x), spline(BELLY, x)
            h = (p.y - low) / max(0.2, top - low)
            mottle = noise.fractal(p * 0.75, 1.0, 2.0, 4)
            c = mix("8C8BE0", "33479C", smooth(0.1, 0.5, h + 0.12 * mottle))
            c = mix(c, "18235C", smooth(0.45, 0.95, h + 0.2 * mottle))
            c = mix(c, "E0DAFF", amount * (0.32 + 0.38 * max(0, wave)))
            c = mix(c, "2A2E86", amount * 0.75 * max(0, -wave))
            # Pale scars and salt freckles.
            fleck = noise.noise(p * 5.3)
            c = mix(c, "A9C3FF", 0.5 * smooth(0.42, 0.62, fleck) * (1 - amount))
            c = mix(c, "7E93E8", 0.35 * smooth(0.12, 0.0, abs(noise.noise(Vector((p.x * 0.5, p.y * 2.2, p.z * 2 + 9))))) * smooth(0.2, 0.5, h))
            if x > 7.7:
                c = mix(c, "0B0E33", 0.9 * smooth(7.7, 8.8, x) * exp(-(((p.y - spline(MOUTH, x)) / 0.05) ** 2)))
            c = mix(c, "0F1546", 0.55 * exp(-(((x - EYE[0]) / 0.42) ** 2 + ((p.y - EYE[1]) / 0.3) ** 2)))
            green = mix(mix("145A5C", "36B795", 0.55 + 0.8 * noise.noise(p * 1.9)), "B6FFC4", 0.28 * smooth(0.1, 0.6, noise.noise(p * 4.1)))
            c = mix(c, green, grown)
            tones[i, j] = (*c, 0.05 * grown)
            row.append(p)
        rows.append(row)
    skin.grid(rows, paint, True, True)

    # Flukes, rolled toward the viewer so their sweep reads from the side.
    for s in (-1, 1):
        for face in (1, -1):
            grid = []
            for i in range(25):
                v = i / 24
                lead = -12.1 - 3.9 * v**1.45
                trail = -13.75 - 2.25 * v**0.62 + 0.09 * sin(v * 23) * sin(pi * v)
                z = s * (0.1 + 3.5 * v - 0.35 * v * v)
                line = []
                for k in range(9):
                    u = k / 8
                    x = lead + (trail - lead) * u
                    thick = 0.19 * (1 - v) ** 0.7 * sin(pi * (0.06 + 0.94 * u) ** 0.6) + 0.004
                    line.append((x, -3.15 - 0.52 * z + face * thick + 0.32 * v * v, z * 0.86))
                grid.append(line)
            skin.grid(grid, lambda i, j, p: (*mix(mix("18235C", "4B62C0", 0.25 + 0.5 * noise.noise(Vector(p) * 1.6) + 0.35 * j / 8), "C9D4FF", 0.75 * smooth(6.5, 8, j) + 0.3 * smooth(0.25, 0.5, noise.noise(Vector(p) * 4))), 0.28 * smooth(6, 8, j)))

    # A low, worn dorsal ridge.
    for i, x in enumerate((-6.6, -8.1, -9.2)):
        h = (0.7, 0.2, 0.12)[i]
        skin.tube([(x + 0.45, ridge(x + 0.45) - 0.12, 0, 0.2), (x + 0.05, ridge(x) + h * 0.45, 0, 0.15), (x - 0.35, ridge(x - 0.35) + h * 0.75, 0, 0.02)], "18235C", "6D86DC", 7)

    def spot(x, a, r, base="8FF6FF", tip="FFFFFF"):
        skin.blob(hide(x, a) + out(x, a) * 0.02, (r, r, 0.03), base, tip, 1, 8 if r > 0.05 else 6, out(x, a))

    # Three rivers of light follow the flank, then break into constellations.
    for a0, drift, n in [(1.18, 0.16, 46), (1.5, 0.12, 54), (1.68, 0.2, 38)]:
        for i in range(n):
            x = 6.2 - 18.2 * i / n
            a = a0 + drift * sin(x * 0.62 + a0 * 5) + 0.05 * sin(i * 2.4)
            size = (0.028 + 0.042 * (0.5 + 0.5 * sin(i * 4.1)) ** 2) * (0.55 + 0.45 * smooth(-13, -5, x))
            for side in (a, 2 * pi - a):
                spot(x, side, size)
    stars = {
        "bear": [(4.6, 1.02), (3.7, 1.2), (3.0, 1.12), (2.2, 1.3), (1.2, 1.22), (0.9, 1.44), (2.0, 1.5), (2.2, 1.3)],
        "bird": [(-0.7, 1.32), (-1.6, 1.18), (-2.6, 1.34), (-3.4, 1.2), (-2.6, 1.34), (-2.9, 1.56), (-3.7, 1.7)],
        "arc": [(-5.2, 1.3), (-6.0, 1.12), (-7.0, 1.16), (-7.8, 1.36), (-8.9, 1.42)],
    }
    for line in stars.values():
        for (x0, a0), (x1, a1) in zip(line, line[1:]):
            pts = [hide(x0 + (x1 - x0) * u, a0 + (a1 - a0) * u) + out(x0 + (x1 - x0) * u, a0 + (a1 - a0) * u) * 0.015 for u in (i / 6 for i in range(7))]
            skin.tube([(*p, 0.011) for p in pts], "6CB8FF", glow=0.75, n=4, steps=1)
        for x, a in line:
            spot(x, a, 0.105, "BFFBFF")
            for k in range(4):
                n = out(x, a)
                across = Vector((cos(k * pi / 2), sin(k * pi / 2), 0))
                skin.petal(hide(x, a) + n * 0.03, across * 0.23, n, 0.03, "BFFBFF", "4FA8FF", (0.9, 0.4), rows=2)

    # Barnacles that bloom: brow, lip, chin and the lee of the fins.
    for x, a, r in [(9.4, 0.62, 0.17), (9.9, 0.7, 0.13), (10.3, 0.55, 0.12), (11.3, 0.8, 0.13), (11.7, 0.95, 0.1), (12.2, 1.05, 0.11), (8.7, 0.8, 0.12), (6.6, 1.24, 0.12),
                    (11.9, 1.95, 0.14), (12.25, 1.85, 0.1), (11.5, 2.02, 0.12), (10.6, 2.0, 0.1), (6.1, 1.62, 0.15), (5.8, 1.72, 0.11), (6.4, 1.75, 0.1), (-9.6, 1.0, 0.09), (-10.4, 0.9, 0.08)]:
        for side in (a, 2 * pi - a):
            p, n = hide(x, side), out(x, side)
            skin.blob(p + n * 0.02, (r * 0.95, r * 0.95, r * 0.62), "5E6CC0", "DCE2FF", n=9, normal=n)
            skin.flower(p + n * r * 0.62, n, r * 1.35, "FF8FC4", "FFE0F0", "FFF6C8", 6, 0.75, rand.uniform(0, 1))
            for k in range(3):
                b = rand.uniform(0, 2 * pi)
                q = hide(x + 0.24 * cos(b), side + 0.09 * sin(b))
                skin.blob(q, (0.055, 0.055, 0.05), "5E6CC0", "DCE2FF", n=7, normal=n)

    # The eye is large, dark and half lidded.
    at = hide(EYE[0], 1.47)
    for i in range(400):
        a = 1.1 + 0.6 * i / 400
        if hide(EYE[0], a).y <= EYE[1]:
            at = hide(EYE[0], a)
            break
    eye = Part("WhaleEye", (at.x, at.y, at.z - 0.09), skin)
    look = (0.12, -0.02, 1)
    eye.blob((0, 0, 0), (0.285, 0.265, 0.24), "0A0C2A", "141A4A", n=20, normal=look)
    eye.blob((0.02, 0, 0.1), (0.2, 0.2, 0.155), "2C49B8", "8CF2FF", 0.55, 18, look)
    eye.blob((0.028, 0, 0.16), (0.125, 0.135, 0.115), "03040F", n=14, normal=look)
    eye.blob((-0.035, 0.085, 0.262), (0.05, 0.05, 0.02), "FFFFFF", glow=1, n=8, normal=look)
    eye.blob((0.095, -0.075, 0.255), (0.022, 0.022, 0.012), "CFF6FF", glow=1, n=6, normal=look)
    lid = Part("WhaleLid", (at.x, at.y, at.z - 0.09), skin)
    # The hood covers the upper third at rest. The runtime rolls it down to blink.
    hood = [[(0.335 * cos(b) * cos(t), max(0.31 * sin(t), 0.085 - 0.0336 * (cos(b) * cos(t)) ** 2), 0.3 * sin(b) * cos(t)) for b in (pi * j / 16 for j in range(17))] for t in (-0.25 + 1.02 * i / 8 for i in range(9))]
    lid.grid(hood, lambda i, j, p: (*mix("4A5DB8", "1C2768", i / 8), 0))
    # Two heavy folds of old skin above, one tucked below like a smile.
    for r, w, high in [(0.345, 0.07, 0.78), (0.46, 0.05, 0.8), (0.36, 0.05, -0.74)]:
        pts = []
        for i in range(13):
            b = pi * (0.03 + 0.94 * i / 12)
            x, y = r * 1.15 * cos(b), r * high * sin(b) - 0.03 * cos(b)
            q = min((hide(at.x + x, 1.0 + 0.006 * m) for m in range(120)), key=lambda v: abs(v.y - at.y - y))
            pts.append((q.x, q.y, q.z - 0.012, w * sin(b) ** 0.6 + 0.004))
        skin.tube(pts, "1B2566", "4F66C8", 7, steps=2)

    # Long pectoral fins on their own shoulders, knuckled along the leading edge.
    for name, s in (("FinNear", 1), ("FinFar", -1)):
        fin = Part(name, (4.4, -4.1, s * 2.65), skin)
        for face in (1, -1):
            grid = []
            for i in range(41):
                v = i / 40
                chord = 1.55 * (1 - v) ** 0.42 * (0.72 + 0.5 * sin(pi * min(1, v * 1.25 + 0.1))) + 0.02
                knuckle = 0.1 * abs(sin(v * 9 * pi)) * (1 - v) ** 0.3
                cx, cy, cz = -0.5 * v - 3.7 * v * v, -0.55 * v - 0.75 * v * v, 5.7 * v - 1.35 * v * v
                line = []
                for k in range(11):
                    u = k / 10
                    x = cx + 0.62 * chord + knuckle * (1 - u) ** 3 - chord * 1.15 * u
                    thick = (0.3 * (1 - v) + 0.035) * sin(pi * (0.03 + 0.97 * u) ** 0.55)
                    line.append((x, cy + face * thick + 0.12 * chord * (u - 0.4), s * cz))
                grid.append(line)
            fin.grid(grid, lambda i, j, p, face=face: (*mix(mix("1C2A6C", "5A72D0", 0.3 + 0.6 * noise.noise(Vector(p) * 1.5) + 0.3 * j / 10) if face > 0 else mix("5E6CC8", "BFC4FF", 0.4 + 0.6 * noise.noise(Vector(p) * 1.5)), "D4DCFF", 0.7 * smooth(8, 10, j) + 0.35 * smooth(0.25, 0.5, noise.noise(Vector(p) * 4.4))), 0.22 * smooth(8, 10, j)))
        for i in range(9):
            v = 0.09 + 0.1 * i
            chord = 1.55 * (1 - v) ** 0.42 * (0.72 + 0.5 * sin(pi * min(1, v * 1.25 + 0.1)))
            c = Vector((-0.5 * v - 3.7 * v * v, -0.55 * v - 0.75 * v * v, s * (5.7 * v - 1.35 * v * v)))
            fin.blob(c + Vector((0.6 * chord, 0.02, 0)), (0.12 * (1.2 - v),) * 3, "5E6CC0", "DCE2FF", n=8)
            if i % 2 == 0:
                fin.flower(c + Vector((0.6 * chord, 0.12 * (1.2 - v), 0)), (0.5, 1, 0.3 * s), 0.17, "FF8FC4", "FFE0F0", n=6, glow=0.75)
            for k in range(3):
                fin.blob(c + Vector((0.25 * chord - 0.3 * k * chord, 0.29 * (1 - v) + 0.03, 0)), (0.045 - 0.008 * k, 0.03, 0.045 - 0.008 * k), "8FF6FF", "FFFFFF", 1, 6)

    garden(Part, mix, smooth, through, rand, ridge, hide, out, moss)


def garden(Part, mix, smooth, through, rand, ridge, hide, out, moss):
    bed = Part("WhaleGarden")
    deep, leaf, dew = "125055", "3FC79A", "D6FFC8"

    def ground(x, z):
        """The skin at this depth, found by walking down from the ridge."""
        a, step = 0, 0.01 if z > 0 else -0.01
        while abs(hide(x, a).z) < abs(z) and abs(a) < 1.4:
            a += step
        return hide(x, a), out(x, a)

    # Turf stays short along the path and thickens toward its edges.
    for i in range(1500):
        x = rand.uniform(-6.6, 6.2)
        z = rand.choice((-1, 1)) * rand.uniform(0.0, 1.0) ** 0.7 * 1.9
        p, n = ground(x, z)
        if moss(x, asin(max(-1, min(1, z / 3)))) < 0.35:
            continue
        near = smooth(0.35, 1.0, abs(z))
        h = rand.uniform(0.07, 0.14) + near * rand.uniform(0.05, 0.28) * (0.6 if z > 0 else 1.3)
        lean = Vector((rand.uniform(-0.55, 0.35), 1, rand.uniform(-0.2, 0.35)))
        c = mix(leaf, dew, rand.random() ** 2)
        bed.petal(p - n * 0.02, (n * 0.4 + lean).normalized() * h, (0, 0, 1), h * 0.13 + 0.008, deep, c, (0, 0.1), rows=3, bend=rand.uniform(-0.2, 0.2), fine=False)
    # Moss cushions and a ragged skirt of leaves where the garden meets her skin.
    for i in range(230):
        x = -6.3 + 12.4 * i / 230 + rand.uniform(-0.1, 0.1)
        for s in (1, -1):
            for m in range(120):
                a = s * (0.55 + m * 0.008)
                if moss(x, a) < 0.5:
                    break
            p, n = hide(x, a), out(x, a)
            down = (hide(x, a + s * 0.05) - p).normalized()
            for k in range(2):
                l = rand.uniform(0.18, 0.5)
                bed.petal(p + n * 0.03 - down * 0.1, (down * 0.9 + n * 0.45 + Vector((rand.uniform(-0.6, 0.3), 0, 0))).normalized() * l, n, l * 0.24, deep, mix(leaf, dew, rand.uniform(0, 0.8)), (0, 0.07), rows=4, bend=-0.25, fine=False)
    for i in range(60):
        x, z = rand.uniform(-5.6, 5.4), rand.choice((-1, 1)) * rand.uniform(0.75, 1.7)
        p, n = ground(x, z)
        r = rand.uniform(0.1, 0.24)
        bed.blob(p, (r * 1.3, r, r * 0.55), "1B6B62", "8CF0B0", 0.03, 10, n)
    # Ferns stand behind the path. A few low ones lean in front of it.
    for x, z, h, d in [(-5.2, -1.0, 1.0, -1), (-4.9, -1.1, 0.8, 1), (-1.7, -1.05, 0.95, -0.8), (-1.4, -1.15, 1.15, 0.7), (-1.1, -1.0, 0.7, 1.1), (1.5, -1.2, 0.8, -0.9), (1.8, -1.1, 1.05, 0.8),
                       (3.6, -1.0, 0.75, -0.8), (4.0, -1.1, 0.95, 0.9), (5.5, -0.9, 0.7, 1), (-3.9, 1.25, 0.42, -1), (-0.4, 1.4, 0.4, 1), (2.7, 1.35, 0.45, 1), (5.2, 1.15, 0.45, -1)]:
        p, n = ground(x, z)
        for k in (-0.5, 0.2, 0.9):
            bed.fern(p, d * (0.75 + 0.5 * k), 0.12 * k, h * rand.uniform(0.8, 1.05), deep, "8CF0B0", 0.12)
    # Night flowers.
    for i in range(46):
        x, z = rand.uniform(-5.8, 5.7), rand.choice((-1, -1, 1)) * rand.uniform(0.62, 1.6)
        p, n = ground(x, z)
        h = rand.uniform(0.12, 0.4) * (1 if z < 0 else 0.55)
        tip = p + n * h + Vector((rand.uniform(-0.08, 0.08), 0, 0.04))
        bed.tube([(*p, 0.013), (*p.lerp(tip, 0.5), 0.01), (*tip, 0.009)], deep, leaf, 4, steps=1)
        hue = rand.choice([("5FD8FF", "E6FCFF"), ("FF8FC4", "FFE6F2"), ("FFC46B", "FFF8D8")])
        bed.flower(tip, (rand.uniform(-0.3, 0.3), 1, 0.7), rand.uniform(0.08, 0.15), *hue, glow=0.7, n=5)
    # Garlands trail down both flanks.
    for i in range(17):
        x = -5.4 + 0.68 * i + rand.uniform(-0.2, 0.2)
        reach = rand.uniform(0.18, 0.75)
        for s in (1, -1):
            pts = [hide(x - 0.25 * u * u, s * (0.86 + reach * u)) + out(x - 0.25 * u * u, s * (0.86 + reach * u)) * 0.07 for u in (k / 10 for k in range(11))]
            bed.tube([(*p, 0.024 * (1 - 0.07 * k)) for k, p in enumerate(pts)], deep, leaf, 4, steps=1)
            for k, p in enumerate(pts[1:]):
                n = out(x, s * 1.1)
                for d in (-1, 1):
                    bed.petal(p, Vector((d * 0.17, -0.13, 0)) + n * 0.08, n, 0.05, deep, mix(leaf, dew, rand.random() * 0.7), (0, 0.06), rows=3, fine=False)
            bed.flower(pts[-1], out(x, s * 1.1) + Vector((0, -0.5, 0)), 0.12, "9FB2FF", "F0F4FF", glow=0.8)

    # An old wisteria, bent by the wind of her passage, has rooted by the shoulder blade.
    p, _ = ground(-3.3, -1.45)
    x, y, z = p
    dark, lit = "24143C", "9A7296"
    trunk = [(x + 0.35, y - 0.1, z, 0.3), (x + 0.12, y + 0.4, z, 0.19), (x + 0.3, y + 0.95, z - 0.05, 0.16), (x - 0.1, y + 1.5, z, 0.13), (x - 0.75, y + 1.95, z + 0.05, 0.09), (x - 1.6, y + 2.15, z, 0.03)]
    bed.tube(trunk, dark, lit, 12, flute=0.12, steps=7)
    limbs = [[(x + 0.05, y + 1.35, z, 0.09), (x + 0.55, y + 1.85, z + 0.1, 0.06), (x + 1.2, y + 2.05, z + 0.05, 0.02)],
             [(x - 0.4, y + 1.75, z, 0.08), (x - 0.35, y + 2.3, z - 0.15, 0.05), (x + 0.1, y + 2.65, z - 0.2, 0.015)],
             [(x + 0.28, y + 0.9, z, 0.07), (x - 0.4, y + 1.15, z - 0.15, 0.04), (x - 1.05, y + 1.3, z - 0.2, 0.012)]]
    for limb in limbs:
        bed.tube(limb, dark, lit, 8, flute=0.1)
    for a in range(6):
        b = a * pi / 3 + 0.3
        q, _ = ground(x + 0.35 + 0.75 * cos(b), z + 0.42 * sin(b))
        bed.tube([(x + 0.3, y + 0.28, z, 0.13), (x + 0.35 + 0.36 * cos(b), y + 0.1, z + 0.22 * sin(b), 0.09), (*(q - Vector((0, 0.07, 0))), 0.03)], dark, lit, 7, flute=0.1)
    # Blossom chains hang from every bough, lilac at the root and white at the tip.
    for limb in [trunk[2:], *limbs]:
        for q in through(limb, 6):
            bx, by, bz = q[:3]
            for k in range(3):
                a = rand.uniform(0, 2 * pi)
                bed.petal((bx, by, bz), (0.3 * cos(a), 0.12 + 0.12 * sin(a), 0.22 * sin(a)), (0, 1, 0.4), 0.07, "2C5C6C", "9CEBC0", (0, 0.08), rows=3, fine=False)
            hang = rand.uniform(0.25, 0.85)
            cx, cz = bx + rand.uniform(-0.12, 0.12), bz + rand.uniform(-0.2, 0.3)
            for k in range(int(hang * 17)):
                u = k / (hang * 17)
                w = 0.075 * (1 - 0.75 * u)
                b = k * 2.4
                bed.blob((cx + w * cos(b), by - 0.05 - hang * u, cz + w * sin(b)), (0.046 * (1.15 - 0.6 * u),) * 3, mix("8B54E0", "E9C8FF", u), mix("C795FF", "FFFFFF", u), 0.35 + 0.35 * u, 5)
