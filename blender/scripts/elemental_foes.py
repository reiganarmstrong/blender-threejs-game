"""The three creatures that carry an element, each grown out of the thing it drops.

Coordinates are X right, Y up, Z toward the face. Pivots named "Living..." hold
only fire, ice or plasma. The runtime distorts those from the pivot outward, so
their roots must sit at the pivot and overlap the body.
"""
from math import cos, pi, sin

from mathutils import Vector


def build(pivot, ball, limb, curl, surface):
    def gem(p, color, rows, n=6, turn=0.0):
        """A cut crystal lofted through (y, radius, x, z) rows with flat facets."""
        surface(p, color, [
            [(x + r * cos(turn + i * 2 * pi / n), y, z + r * sin(turn + i * 2 * pi / n)) for i in range(n)]
            for y, r, x, z in rows
        ], False)

    def spike(p, color, root, tip, r, n=5):
        """An icicle: a short collar, a belly, then a long taper."""
        a, b = Vector(root), Vector(tip)
        limb(p, color, [a, a.lerp(b, 0.22), a.lerp(b, 0.6), b], [r * 0.7, r, r * 0.52, 0.001], n, False)

    def bolt(p, color, points, widths, thick=0.03, normal=(0, 0, 1)):
        """A flat zigzag blade with a raised spine."""
        pts = [Vector(q) for q in points]
        up = Vector(normal)
        rings = []
        for i, (pt, w) in enumerate(zip(pts, widths)):
            along = (pts[min(i + 1, len(pts) - 1)] - pts[max(0, i - 1)]).normalized()
            side = along.cross(up).normalized()
            h = thick * min(1, w / 0.05)
            rings.append([pt - side * w, pt + up * h, pt + side * w, pt - up * h])
        surface(p, color, rings, False)

    ember(pivot, ball, limb, curl)
    frost(pivot, ball, limb, gem, spike)
    volt(pivot, ball, limb, bolt)


def ember(pivot, ball, limb, curl):
    # A stag beetle of cooling basalt: molten heart, split plates, burning mane
    # and a scorpion tail that ends in a torch.
    basalt, crust, magma, flame, white = "2A1420", "4A2230", "E8380F", "FF7A1C", "FFE58A"
    bug = pivot("Skitter", (2.63, 0, 0))
    ball(bug, magma, (0, 0.37, -0.03), (0.35, 0.265, 0.42), 20)
    ball(bug, flame, (0, 0.3, 0.05), (0.32, 0.19, 0.4), 20)
    # Rows of rock slabs. The gaps between them are the glow.
    for row, (z, reach, lift) in enumerate([(-0.33, 0.27, 0.86), (-0.13, 0.355, 1), (0.09, 0.355, 1), (0.28, 0.27, 0.9)]):
        for j in range(5):
            a = pi * (0.1 + 0.2 * j) + 0.05 * sin(row * 2.4 + j)
            out = Vector((cos(a), sin(a) * 0.86 * lift, 0))
            at = Vector((0, 0.35, z)) + out * reach
            slab = 0.118 + 0.014 * cos(row * 3 + j * 2)
            lean = Vector((0, 0, -0.05))
            limb(bug, crust if (row + j) % 2 else basalt,
                 [at - out * 0.07, at + out * 0.012 + lean * 0.4, at + out * (0.066 + 0.02 * sin(j * 2 + row)) + lean],
                 [slab, slab * 0.96, slab * 0.52], 6, False)
    # Heavy brow, furnace mouth and slanted eyes.
    ball(bug, basalt, (0, 0.36, 0.4), (0.262, 0.2, 0.2), 14)
    ball(bug, magma, (0, 0.265, 0.5), (0.158, 0.07, 0.1), 12)
    ball(bug, white, (0, 0.262, 0.548), (0.1, 0.034, 0.063), 10)
    for s in (-1, 1):
        limb(bug, crust, [(s * 0.02, 0.45, 0.55), (s * 0.13, 0.498, 0.553), (s * 0.27, 0.6, 0.45)], [0.03, 0.062, 0.02], 6, False)
        limb(bug, white, [(s * 0.055, 0.393, 0.592), (s * 0.128, 0.423, 0.578), (s * 0.212, 0.482, 0.5)], [0.012, 0.047, 0.006], 8)
        # Stag horns: black at the root, white-hot at the points.
        horn = [(s * 0.15, 0.47, 0.44), (s * 0.35, 0.66, 0.6), (s * 0.37, 0.92, 0.75), (s * 0.17, 1.02, 0.9)]
        curl(bug, basalt, horn, [0.09, 0.083, 0.05, 0.004], 9)
        curl(bug, flame, [(s * 0.372, 0.86, 0.72), (s * 0.31, 0.985, 0.8), (s * 0.12, 1.045, 0.93)], [0.052, 0.045, 0.002], 8)
        curl(bug, crust, [(s * 0.34, 0.7, 0.62), (s * 0.45, 0.8, 0.68), (s * 0.5, 0.93, 0.7)], [0.052, 0.035, 0.002], 7)
        # Pincers under the furnace.
        curl(bug, basalt, [(s * 0.15, 0.26, 0.48), (s * 0.26, 0.2, 0.66), (s * 0.07, 0.19, 0.8)], [0.06, 0.055, 0.004], 8)
        for j in range(3):
            # Tripod gait: the ankle folds under a raised knee on the return stroke.
            key = f"{s}_{j}"
            hip = pivot("Coxa" + key, (s * 0.28, 0.29, (j - 1) * 0.18), bug)
            knee_at = (s * 0.25, 0.09, (j - 1) * 0.13)
            limb(hip, basalt, [(0, 0, 0), tuple(v * 0.5 for v in knee_at), knee_at], [0.072, 0.086, 0.05], 6, False)
            shin = pivot("Shin" + key, knee_at, hip)
            ball(shin, flame, (0, 0, 0), (0.064, 0.064, 0.064), 10)
            limb(shin, crust, [(0, -0.02, 0), (s * 0.1, -0.15, 0.01), (s * 0.13, -0.38, 0.053)], [0.05, 0.07, 0.006], 6, False)

    mane = pivot("LivingMane", (0, 0.52, -0.1), bug)
    for row in range(3):
        for j in range(5):
            u = (j - 2) / 2
            z = 0.26 - row * 0.2
            h = (0.46 + 0.1 * row) * (1 - 0.36 * u * u)
            curl(mane, flame, [(u * 0.25, -0.1 * abs(u), z), (u * 0.33, h * 0.38, z - 0.06),
                               (u * 0.27, h * 0.74, z - 0.21), (u * 0.33, h, z - 0.32)],
                 [0.085, 0.112, 0.062, 0.002], 9)
    tail = pivot("Stinger", (0, 0.42, -0.37), bug)
    arc = [(0, 0, 0), (0, 0.14, -0.24), (0, 0.4, -0.33), (0, 0.65, -0.24), (0, 0.8, -0.05)]
    curl(tail, magma, arc, [0.12, 0.1, 0.082, 0.07, 0.06], 10)
    for j in range(4):
        a, b = Vector(arc[j]), Vector(arc[j + 1])
        r = 0.158 - 0.022 * j
        limb(tail, basalt if j % 2 else crust, [a.lerp(b, 0.12), a.lerp(b, 0.45), a.lerp(b, 0.82)], [r * 0.8, r, r * 0.62], 6, False)
    torch = pivot("LivingTorch", (0, 0.8, -0.03), tail)
    ball(torch, white, (0, 0.03, 0.03), (0.13, 0.13, 0.13), 14)
    for j in range(6):
        a = j * pi / 3
        curl(torch, flame, [(0.05 * cos(a), -0.05, 0.03 + 0.05 * sin(a)), (0.16 * cos(a), 0.12, 0.05 + 0.15 * sin(a)),
                            (0.1 * cos(a + 0.6), 0.34, 0.02 + 0.1 * sin(a + 0.6)), (0.05 * cos(a + 1), 0.5 + 0.05 * cos(j * 2), -0.05)],
             [0.07, 0.1, 0.058, 0.002], 9)


def frost(pivot, ball, limb, gem, spike):
    # A drifting ice regalia: cut-crystal bell, tall crown, snow mask and
    # jointed icicle arms with a snowflake at each wrist.
    deep, mid, ice, snow = "123E7E", "3D8FD8", "8EE9FF", "F2FFFF"
    lamp = pivot("Lantern", (2.62, 2.02, 0))
    gem(lamp, mid, [(-0.03, 0.47, 0, 0), (0.09, 0.56, 0, 0), (0.25, 0.44, 0, 0), (0.41, 0.2, 0, 0)], 8, pi / 8)
    gem(lamp, snow, [(-0.055, 0.455, 0, 0), (-0.015, 0.585, 0, 0), (0.045, 0.6, 0, 0), (0.075, 0.53, 0, 0)], 8, pi / 8)
    # Snow mask sheltered by the bell. Dark sockets keep the face readable.
    ball(lamp, snow, (0, -0.13, 0.04), (0.29, 0.29, 0.27), 20)
    ball(lamp, ice, (0, -0.36, 0.05), (0.16, 0.14, 0.15), 14)
    spike(lamp, ice, (0, -0.33, 0.1), (0, -0.66, 0.13), 0.095)
    for s in (-1, 1):
        ball(lamp, deep, (s * 0.115, -0.125, 0.26), (0.079, 0.104, 0.052), 14)
        ball(lamp, ice, (s * 0.115, -0.11, 0.3), (0.036, 0.057, 0.022), 10)
        limb(lamp, mid, [(s * 0.03, -0.02, 0.3), (s * 0.13, 0.015, 0.29), (s * 0.25, 0.06, 0.2)], [0.012, 0.034, 0.005], 6, False)
    # Uneven icicles hang around the hem.
    for i in range(14):
        a = i * 2 * pi / 14 + 0.12
        if sin(a) > 0.55:  # leave the face open
            continue
        x, z = 0.52 * cos(a), 0.52 * sin(a)
        spike(lamp, ice if i % 2 else snow, (x, 0.0, z), (x * 1.03, -0.27 - 0.13 * abs(sin(i * 2.3)), z * 1.03), 0.062)

    crown = pivot("LivingCrown", (0, 0.27, 0), lamp)
    spike(crown, snow, (0, 0, 0), (0, 0.86, -0.03), 0.17, 6)
    for i in range(7):
        a = i * 2 * pi / 7 + pi / 2
        h = 0.62 + 0.1 * cos(i * 2.6)
        spike(crown, ice if i % 2 else mid, (0.17 * cos(a), -0.05, 0.17 * sin(a)), (0.44 * cos(a), h, 0.42 * sin(a)), 0.115)
    for i in range(8):
        a = i * 2 * pi / 8 + 0.2
        spike(crown, mid if i % 2 else snow, (0.33 * cos(a), -0.12, 0.33 * sin(a)), (0.78 * cos(a), 0.13 + 0.07 * sin(i * 2), 0.74 * sin(a)), 0.085)

    halo = pivot("LivingHalo", (0, 0.08, 0), lamp)
    for i in range(6):
        a = i * pi / 3
        x, z = 0.88 * cos(a), 0.88 * sin(a)
        gem(halo, snow if i % 2 else ice, [(-0.15, 0.001, x, z), (-0.03, 0.062, x, z), (0.02, 0.062, x, z), (0.17, 0.001, x, z)], 5, a)

    for s in (-1, 1):
        for j in range(3):
            # Separate tips let each arm trail the bell's contraction.
            key = f"{s}_{j}"
            arm = pivot("Tendril" + key, (s * (0.13 + j * 0.15), -0.04, (j - 1) * 0.16 - 0.08), lamp)
            reach = 0.27 + 0.044 * cos(j * 2.1)
            for k in range(3):
                if k:
                    arm = pivot(f"Curl{k}_{key}", (0, -reach, 0), arm)
                r = 0.066 - 0.014 * k
                limb(arm, (mid, ice, snow)[k], [(0, 0.02, 0), (0, -reach * 0.35, 0), (0, -reach * 0.93, 0)], [r * 0.45, r, r * 0.3], 5, False)
                ball(arm, snow, (0, 0, 0), (r * 0.72,) * 3, 8)
            # The wrists end in six-armed flakes.
            for i in range(3):
                a = i * pi / 3
                v = Vector((cos(a), sin(a), 0)) * 0.1
                at = Vector((0, -reach - 0.05, 0))
                limb(arm, snow, [at - v, at, at + v], [0.001, 0.027, 0.001], 4, False)


def volt(pivot, ball, limb, bolt):
    # A storm moth: thunderhead ruff, forked antennae, wings of folded
    # lightning and a long bolt for a tail.
    night, violet, lilac, gold, white = "24104A", "5B2AA8", "A873FF", "FFC414", "FFFBB0"
    moth = pivot("Orchid", (-3.19, 1.93, 0))
    ball(moth, night, (0, -0.1, -0.02), (0.165, 0.33, 0.17), 16)
    for i in range(4):
        y = -0.02 - i * 0.105
        r = 0.176 - 0.026 * i
        limb(moth, gold if i % 2 else violet, [(0, y, -0.02), (0, y - 0.055, -0.02)], [r, r * 0.92], 8, False)
    # Billows of cloud around the neck and shoulders.
    for i in range(11):
        a = i * 2 * pi / 11
        r = 0.115 + 0.026 * cos(i * 2.7)
        ball(moth, (night, violet, "3C1C78")[i % 3], (0.225 * cos(a), 0.075 + 0.045 * sin(i * 1.9), 0.16 * sin(a) - 0.02), (r * 1.1, r, r), 12)
    ball(moth, "331A66", (0, 0.24, 0.05), (0.205, 0.185, 0.185), 18)
    for s in (-1, 1):
        # Narrow burning eyes under a pointed brow.
        limb(moth, white, [(s * 0.035, 0.205, 0.225), (s * 0.106, 0.243, 0.215), (s * 0.196, 0.325, 0.125)], [0.014, 0.05, 0.003], 8)
        bolt(moth, gold, [(s * 0.055, 0.36, 0.08), (s * 0.18, 0.5, 0.05), (s * 0.12, 0.56, 0.05), (s * 0.31, 0.73, 0.02),
                          (s * 0.25, 0.78, 0.02), (s * 0.43, 0.98, 0.02)], [0.034, 0.044, 0.04, 0.034, 0.03, 0.001], 0.025)
        bolt(moth, gold, [(s * 0.2, 0.62, 0.04), (s * 0.34, 0.6, 0.06), (s * 0.35, 0.66, 0.06), (s * 0.52, 0.66, 0.08)], [0.03, 0.027, 0.024, 0.001], 0.02)
        wing = pivot("Petal" + str(s), (s * 0.107, 0.049, -0.03), moth)
        # Dark storm membrane first, then the lit bolts that vein it.
        for tip, root, w in [((0.82, 0.62), (0.02, 0.05), 0.2), ((0.74, 0.18), (0.02, 0.0), 0.2), ((0.5, -0.34), (0.02, -0.06), 0.17)]:
            a, b = Vector((s * root[0], root[1], -0.012)), Vector((s * tip[0], tip[1], -0.03))
            bolt(wing, violet, [a, a.lerp(b, 0.3), a.lerp(b, 0.66), b], [0.07, w, w * 0.8, 0.002], 0.02)
        plume = pivot("LivingWing" + str(s), (0, 0, 0), wing)
        for (x, y), w, c in [((1.0, 0.86), 0.074, gold), ((1.04, 0.36), 0.066, gold), ((0.86, -0.1), 0.058, lilac), ((0.6, -0.6), 0.06, gold)]:
            end = Vector((s * x, y, 0.02))
            across = Vector((-end.y, end.x, 0)).normalized() * s
            pts = [Vector((0, 0, 0.02))]
            for u, k in [(0.32, 0.075), (0.3, -0.045), (0.66, 0.055), (0.63, -0.05)]:
                pts.append(end * u + across * k)
            pts.append(end)
            bolt(plume, c, pts, [w * 0.6, w, w * 1.05, w * 0.92, w * 0.85, 0.001], 0.038)
            bolt(plume, white, [p * 0.97 + Vector((0, 0, 0.03)) for p in pts], [0.012, 0.02, 0.02, 0.018, 0.016, 0.001], 0.018)
    tail = pivot("LivingTail", (0, -0.36, -0.03), moth)
    bolt(tail, gold, [(0, 0.04, 0), (0.11, -0.2, 0), (-0.05, -0.18, 0), (0.09, -0.47, 0), (-0.06, -0.44, 0), (0.03, -0.86, 0)],
         [0.05, 0.075, 0.075, 0.06, 0.055, 0.001], 0.04)
    for s in (-1, 1):
        bolt(tail, lilac, [(s * 0.04, 0.04, -0.04), (s * 0.2, -0.13, -0.05), (s * 0.13, -0.17, -0.05), (s * 0.31, -0.4, -0.05)],
             [0.03, 0.045, 0.04, 0.001], 0.025)
