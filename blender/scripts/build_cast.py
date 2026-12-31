"""Build the articulated cast. Coordinates below use X right, Y up, Z toward camera."""

import math
from pathlib import Path

import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
pi, cos, sin = math.pi, math.cos, math.sin


def xyz(p):
    return Vector((p[0], -p[2], p[1]))


def pivot(name, p=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = xyz(p)
    return obj


# One mesh per moving part, with linear vertex colours.
parts = {}


def surface(parent, color, rings, smooth=True):
    verts, faces, colors, shading = parts.setdefault(parent, ([], [], [], []))
    start, count = len(verts), len(rings[0])
    rgb = [
        ((int(color[i : i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (0, 2, 4)
    ]
    for j, ring in enumerate(rings):
        for i, point in enumerate(ring):
            verts.append(xyz(point))
            colors.append((*rgb, 1))
            if j:
                a = start + (j - 1) * count + i
                b = start + (j - 1) * count + (i + 1) % count
                faces.append((a, a + count, b + count, b))
                shading.append(smooth)
    faces.extend(
        [
            tuple(range(start, start + count)),
            tuple(reversed(range(len(verts) - count, len(verts)))),
        ]
    )
    shading.extend([False, False])


def smooth_path(rows, steps=3):
    """Interpolate profiles while preserving the artist-defined knots."""
    result = []
    for i in range(len(rows) - 1):
        a, b, c, d = [
            Vector(rows[max(0, min(j, len(rows) - 1))])
            for j in (i - 1, i, i + 1, i + 2)
        ]
        for j in range(steps):
            u = j / steps
            result.append(
                b
                + 0.5
                * u
                * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
            )
    return [*result, rows[-1]]


def curl(p, c, points, radii, n=12):
    profile = smooth_path([(*pt, r) for pt, r in zip(points, radii)])
    limb(p, c, [v[:3] for v in profile], [max(0.0001, v[3]) for v in profile], n)


def form(p, c, rows, n=24):
    surface(
        p,
        c,
        [
            [
                (rx * cos(i * 2 * pi / n) + x, y, rz * sin(i * 2 * pi / n) + z)
                for i in range(n)
            ]
            for y, rx, rz, x, z in rows
        ],
    )


def ball(p, c, at, size, n=16):
    x, y, z = at
    w, h, d = size
    form(
        p,
        c,
        [
            (y + h * sin(a), w * cos(a), d * cos(a), x, z)
            for a in [(i / (n // 2) - 0.5) * pi * 0.999 for i in range(n // 2 + 1)]
        ],
        n,
    )


def limb(p, c, points, radii, n=10, soft=True):
    rings = []
    pts = list(map(Vector, points))
    axis = (
        Vector((1, 0, 0))
        if abs((pts[-1] - pts[0]).normalized().x) < 0.85
        else Vector((0, 1, 0))
    )
    for i, pt in enumerate(pts):
        tangent = (pts[min(i + 1, len(pts) - 1)] - pts[max(0, i - 1)]).normalized()
        side = tangent.cross(axis).normalized()
        axis = side.cross(tangent)
        rings.append(
            [
                pt
                + radii[i] * (cos(j * 2 * pi / n) * axis - sin(j * 2 * pi / n) * side)
                for j in range(n)
            ]
        )
    surface(p, c, rings, soft)


ink, hair, skin, gold, navy, milk, teal = (
    "191322",
    "271927",
    "BD754C",
    "FFBC50",
    "243563",
    "FFE4AF",
    "52FFF2",
)


def eye(p, x, y, z, r):
    ball(p, "211520", (x, y, z), (r, r * 1.28, r * 0.61), 24)
    ball(p, "9F5832", (x, y - 0.18 * r, z + 0.29 * r), (0.825 * r, r, r * 0.36))
    ball(p, "160E19", (x, y + 0.08 * r, z + 0.42 * r), (0.725 * r, 0.94 * r, r * 0.33))
    ball(p, "FFE9BC", (x + r * 0.38, y - r * 0.53, z + r * 0.61), (r * 0.13,) * 3, 10)
    ball(p, "FFFFFF", (x - r * 0.23, y + r * 0.46, z + r * 0.69), (r * 0.29,) * 3, 10)


def face(p, man=False):
    c = "905039" if man else skin
    form(
        p,
        c,
        smooth_path(
            [
                (-0.34, 0.075, 0.09, 0, 0.05),
                (-0.29, 0.212, 0.201, 0, 0.04),
                (-0.17, 0.301, 0.274, 0, 0.016),
                (-0.03, 0.33, 0.31, 0, 0),
                (0.13, 0.33, 0.30, 0, -0.01),
                (0.26, 0.296, 0.266, 0, -0.02),
                (0.34, 0.22, 0.2, 0, -0.02),
                (0.39, 0.115, 0.11, 0, -0.02),
                (0.405, 0.02, 0.02, 0, -0.02),
            ]
        ),
        40,
    )
    for s in [-1, 1]:
        ball(p, c, (s * 0.325, -0.052, 0), (0.055, 0.086, 0.052))
        if man:
            # Eyes, brows and mouth on their own pivots so the face can emote.
            look = pivot(p.name + "Eye" + str(s), (s * 0.13, -0.02, 0.28), p)
            ball(look, "FFEFCD", (s * 0.007, 0.001, -0.003), (0.084, 0.046, 0.025))
            eye(look, -s * 0.007, 0, 0.01, 0.04)
        else:
            lash = pivot("Lash" + str(s), (s * 0.134, -0.029, 0.278), p)
            lash.rotation_euler.z = s * 0.36
            eye(lash, 0, 0, 0, 0.061)
            curl(
                lash,
                ink,
                [
                    (-s * 0.051, 0.028, 0.006),
                    (0, 0.072, 0.008),
                    (s * 0.043, 0.058, 0.003),
                    (s * 0.077, 0.066, 0),
                ],
                [0.004, 0.011, 0.011, 0.001],
            )
            blush = pivot("Blush" + str(s), (s * 0.196, -0.116, 0.234), p)
            blush.rotation_euler.z = s * 0.6
            ball(blush, "EB8463", (0, 0, 0), (0.051, 0.018, 0.009))
            for j in range(3):
                ball(
                    blush,
                    "A5533D",
                    (0.02 * (j - 1), 0.005 * (j % 2), 0.008),
                    (0.004,) * 3,
                    8,
                )
            ball(p, gold, (s * 0.324, -0.124, 0.071), (0.022,) * 3)
        a = 0.071 if man else 0.097
        o = (s * 0.14, 0.09, 0.26) if man else (0, 0, 0)
        brow = pivot(p.name + "Brow" + str(s), o, p) if man else p
        curl(
            brow,
            hair,
            [
                tuple(v - w for v, w in zip(q, o))
                for q in [
                    (s * 0.058, a, 0.304),
                    (s * 0.127, 0.099, 0.277),
                    (s * 0.186, 0.095, 0.239),
                    (s * 0.225, 0.076, 0.213),
                ]
            ],
            [
                0.016 if man else 0.006,
                0.024 if man else 0.011,
                0.017 if man else 0.009,
                0.002,
            ],
        )
    ball(
        p,
        c,
        (0, -0.096, 0.3),
        (0.059 if man else 0.032, 0.053 if man else 0.024, 0.05 if man else 0.028),
    )
    o = (0, -0.186, 0.285) if man else (0, 0, 0)
    mouth = pivot(p.name + "Mouth", o, p) if man else p
    curl(
        mouth,
        "652632",
        [
            tuple(v - w for v, w in zip(q, o))
            for q in [(-0.064, -0.177, 0.286), (0, -0.195, 0.284), (0.064, -0.174, 0.285)]
        ],
        [0.003, 0.009, 0.003],
    )


girl = pivot("Wanderer")
head = pivot("Head", (0, 1.45, 0), girl)
face(head)
ball(head, hair, (0, 0.035, -0.055), (0.354, 0.35, 0.308))
head.scale = (1.17, 1.17, 1.13)
# Positions are authored in parent space and stored relative to the hair pivot.
hair_roots = {}


def hair_pivot(name, at, parent):
    hair_roots[name] = Vector(at)
    return pivot(name, at, parent)


def strand(p, c, points, radii, n=8):
    o = hair_roots[p.name]
    curl(p, c, [tuple(Vector(q) - o) for q in points], radii, n)


# Sweep the part out over the temples, then turn the ends back in.
fringe = hair_pivot("Fringe", (0, 0.2, 0), head)
for s in (-1, 1):
    for j in range(3):
        d = j / 2
        pts = [
            (-0.055 + s * 0.05 * d, 0.213, 0.255 - 0.055 * d),
            (s * (0.16 + 0.055 * d), 0.146 + 0.03 * d, 0.246 - 0.1 * d),
            (s * (0.296 + 0.04 * d), 0.056, 0.167 - 0.125 * d),
            (s * (0.332 + 0.045 * d), -0.13, 0.156 - 0.137 * d),
            (s * (0.318 + 0.071 * d), -0.32, 0.212 - 0.15 * d),
            (s * (0.351 + 0.07 * d), -0.51, 0.243 - 0.165 * d),
            (s * (0.307 + 0.064 * d), (-0.59, -0.713, -0.665)[j] + s * 0.022, (0.218, 0.163, 0.128)[j]),
        ]
        strand(fringe, ("352233", "301E2E", hair)[j], pts,
               [0.046, 0.06, 0.064, 0.065, 0.058, 0.042, 0.001], 14)

# Flatten each lock along the arc of the head. Overlap adjacent edges until
# the soft S bend at the hem, where the locks separate into staggered tips.
mane = hair_pivot("Mane", (0, 0.2, 0), head)
for i in range(13):
    u = (i - 6) / 6
    a = u * 1.54
    length = 0.86 - 0.15 * u * u + 0.051 * cos(i * 2.5)
    rings = []
    # Height, horizontal and rear radii, rear offset, lock width and thickness.
    for y, rx, rz, back, width, depth in smooth_path([
        (0.21, 0.293, 0.269, 0.038, 0.067, 0.045),
        (0.14, 0.331, 0.30, 0.047, 0.075, 0.052),
        (0.015, 0.36, 0.327, 0.059, 0.084, 0.065),
        (-0.19, 0.356, 0.302, 0.095, 0.086, 0.073),
        (-0.41, 0.388, 0.264, 0.167, 0.091, 0.077),
        (-length * 0.79, 0.414, 0.234, 0.232, 0.077, 0.06),
        (-length * 0.91, 0.402, 0.212, 0.252, 0.042, 0.033),
        (-length, 0.358, 0.206, 0.209, 0.001, 0.001),
    ], 4):
        bend = max(0, -y / length)
        angle = a + 0.135 * sin(6 * bend + u * 3) * bend + 0.036 * sin(i * 2.3) * bend ** 3
        x = rx * sin(angle)
        z = -back - rz * cos(angle)
        ring = []
        for j in range(16):
            t = j * pi / 8
            w, h = width * cos(t), depth * sin(t)
            ring.append((x + w * cos(angle) + h * sin(angle), y - 0.2,
                         z + w * sin(angle) - h * cos(angle)))
        rings.append(ring)
    surface(mane, ("301E2E", "352233", "2E1D2C", "322030")[i % 4], rings)


# Slouched beret with a turned ribbed band and a small enamel flower pin.
form(
    head,
    "EBB97F",
    smooth_path(
        [
            (0.172, 0.363, 0.352, 0, 0),
            (0.247, 0.425, 0.399, -0.018, -0.01),
            (0.342, 0.452, 0.422, -0.064, -0.031),
            (0.436, 0.387, 0.362, -0.082, -0.047),
            (0.498, 0.238, 0.251, -0.092, -0.068),
            (0.516, 0.01, 0.012, -0.097, -0.072),
        ]
    ),
    48,
)
form(head, "BD8252", [(0.144, 0.399, 0.389, 0, -0.023), (0.236, 0.408, 0.401, 0, -0.023)], 48)
for i in range(68):
    a = i * pi / 34
    curl(
        head,
        "DCA56E",
        [
            (0.394 * cos(a), 0.143, -0.023 + 0.384 * sin(a)),
            (0.402 * cos(a + 0.016), 0.178, -0.023 + 0.393 * sin(a + 0.016)),
            (0.405 * cos(a + 0.032), 0.222, -0.023 + 0.399 * sin(a + 0.032)),
            (0.398 * cos(a + 0.039), 0.241, -0.023 + 0.393 * sin(a + 0.039)),
        ],
        [0.008, 0.014, 0.014, 0.005],
        8,
    )
ball(head, "B27343", (-0.1, 0.535, -0.07), (0.037, 0.04, 0.036))
pin = pivot("WildRose", (-0.263, 0.236, 0.322), head)
pin.rotation_euler.z = -0.6
for i in range(6):
    a = i * pi / 3
    ball(pin, "FFDA8B", (0.053 * cos(a), 0.053 * sin(a), 0.018), (0.032, 0.032, 0.018))
ball(pin, "BB512C", (0, 0, 0.036), (0.033, 0.033, 0.019))
ball(pin, gold, (0, 0, 0.047), (0.021, 0.021, 0.015))


# Flared pleated coat, overlapping capelet, piping and brass closures.
def pleats(color, rows):
    surface(
        girl,
        color,
        [
            [
                (
                    w * cos(a) * (1 + 0.035 * cos(10 * a)),
                    y + 0.012 * sin(5 * a),
                    z + d * sin(a) * (1 + 0.035 * cos(10 * a)),
                )
                for a in (2 * pi * i / 80 for i in range(80))
            ]
            for y, w, d, z in rows
        ],
    )


pleats(
    navy,
    [
        (0.421, 0.403, 0.342, -0.051),
        (0.47, 0.416, 0.349, -0.049),
        (0.66, 0.348, 0.294, -0.028),
        (0.917, 0.264, 0.22, 0),
        (1.16, 0.264, 0.184, 0),
    ],
)
pleats("E8993F", [(0.446, 0.417, 0.354, -0.05), (0.463, 0.422, 0.357, -0.05)])
pleats(
    "324879",
    [
        (0.825, 0.393, 0.286, -0.033),
        (0.889, 0.371, 0.277, -0.022),
        (1.04, 0.359, 0.246, -0.016),
        (1.127, 0.291, 0.214, 0),
        (1.16, 0.187, 0.175, 0),
    ],
)
pleats("F6C776", [(0.826, 0.398, 0.29, -0.033), (0.842, 0.396, 0.289, -0.033)])
ball(girl, "BD4336", (0, 1.127, 0.021), (0.301, 0.091, 0.24))
ball(girl, "E56039", (0, 1.092, 0.035), (0.286, 0.055, 0.243))
for j in range(3):
    y = 1.006 - j * 0.151
    z = [0.243, 0.265, 0.27][j]
    for side in [-1, 1]:
        ball(girl, "8D4B30", (side * 0.082, y, z), (0.053, 0.033, 0.02))
    limb(
        girl,
        gold,
        [(-0.086, y, z + 0.016), (0, y, z + 0.032), (0.086, y, z + 0.016)],
        [0.016, 0.012, 0.016],
    )
    ball(girl, "FFE3A1", (0.053, y, z + 0.038), (0.014, 0.031, 0.012))
# Gold hem embroidery and matching flecks along the capelet.
for i in range(31):
    a = math.pi * (i + 0.5) / 31
    r = 1 + 0.035 * cos(10 * a)
    x, z = 0.42 * cos(a) * r, -0.047 + 0.359 * sin(a) * r
    y = 0.494 + 0.012 * sin(a * 5)
    ball(girl, "E5AC51", (x, y, z), (0.008, 0.011, 0.008), 8)
    if i % 3 == 0:
        limb(
            girl,
            "E1A551",
            [
                (x, y + 0.017, z),
                (x * 0.966, y + 0.046, z * 0.98),
                (x * 0.93, y + 0.069, z * 0.965),
            ],
            [0.002, 0.014, 0.001],
            6,
        )
for s, label in [(-1, "Near"), (1, "Far")]:
    leg = pivot(label + "Leg", (s * 0.134, 0.621, 0), girl)
    limb(
        leg, "202039", [(0, 0, 0), (0, -0.357, 0), (0, -0.51, 0)], [0.106, 0.071, 0.064]
    )
    boot = pivot(label + "Boot", (0, -0.296, 0), leg)
    limb(
        boot,
        "66383A",
        [(0, 0.021, 0), (0, -0.201, 0), (0, -0.29, 0)],
        [0.098, 0.084, 0.086],
    )
    ball(boot, "6C3931", (0, -0.25, 0.05), (0.098, 0.077, 0.151))
    limb(boot, "C2854E", [(0, 0, 0), (0, -0.04, 0)], [0.103, 0.101])
    ball(boot, "382538", (0, -0.285, 0.055), (0.102, 0.042, 0.154))
    ball(boot, gold, (s * 0.088, -0.069, 0.02), (0.018, 0.031, 0.036))
    for j in range(2):
        limb(
            boot,
            "D09965",
            [
                (-0.049, -0.126 - j * 0.038, 0.069),
                (0, -0.122 - j * 0.038, 0.09),
                (0.049, -0.126 - j * 0.038, 0.069),
            ],
            [0.009] * 3,
            8,
        )
    arm = pivot(label + "Arm", (s * 0.289, 1.057, 0), girl)
    limb(
        arm,
        milk,
        [
            (0, 0.036, 0),
            (s * 0.038, -0.13, 0.026),
            (s * 0.046, -0.237, 0.129),
            (s * 0.044, -0.26, 0.235),
        ],
        [0.071, 0.1, 0.094, 0.075],
    )
    limb(
        arm,
        "EDBC80",
        [(s * 0.044, -0.25, 0.172), (s * 0.044, -0.26, 0.212)],
        [0.09, 0.085],
    )
    ball(arm, skin, (s * 0.021, -0.214, 0.258), (0.047, 0.043, 0.057))
    ball(arm, skin, (s * 0.044, -0.26, 0.27), (0.08, 0.081, 0.088))
stick = pivot("Stick", (-0.044, -0.26, 0.27), bpy.data.objects["NearArm"])
path = [
    (0, -0.132, -0.119),
    (0, 0, 0),
    (0, 0.231, 0.25),
    (0.01, 0.329, 0.47),
    (0, 0.604, 0.666),
    (-0.028, 0.726, 0.874),
]
limb(stick, "A86031", path, [0.048, 0.039, 0.048, 0.061, 0.039, 0.011], 8, False)
limb(stick, gold, [(x - 0.037, y, z) for x, y, z in path], [0.012] * 6, 6)
limb(
    stick,
    "CF8651",
    [path[3], (0.02, 0.538, 0.481), (0.02, 0.622, 0.431)],
    [0.046, 0.021, 0.004],
)
for i in range(3):
    limb(
        stick,
        teal,
        [
            path[4],
            (-0.024, 0.643 + 0.068 * i, 0.847 - i * 0.122),
            (0, 0.62 + 0.12 * i, 0.943 - i * 0.185),
        ],
        [0.008, 0.049, 0.002],
    )
ball(stick, "BCFFF2", path[5], (0.055,) * 3)

dog = pivot("Hound", (-1.58, 0, 0))
fur, dark = "5B5757", "393538"
ball(dog, fur, (0, 0.613, 0), (0.246, 0.277, 0.54))
stripes = ["ED4080", "FFA0A8", "FFBA18", "FFF6D6", "FF2771", "B6EA38", "FA437C"]
for i, c in enumerate(stripes):
    z = -0.437 + i * 0.126

    def radius(t):
        return 0.22 + 0.073 * cos(t * 3.5)

    limb(
        dog,
        c,
        [(0, 0.63, z), (0, 0.63, z + 0.063), (0, 0.63, z + 0.127)],
        [radius(z), radius(z + 0.063) + 0.006, radius(z + 0.127)],
        20,
    )
neck = pivot("Muzzle", (0, 0.917, 0.468), dog)
neck.scale = (1.18, 1.18, 1.18)
form(neck, fur, smooth_path([
    (-0.233, 0.106, 0.145, 0, 0.051),
    (-0.154, 0.202, 0.225, 0, 0.022),
    (0.015, 0.266, 0.265, 0, 0),
    (0.139, 0.268, 0.247, 0, -0.012),
    (0.218, 0.209, 0.192, 0, -0.016),
    (0.248, 0.083, 0.093, 0, -0.021),
]), 36)
limb(dog, "C32D63", [(0, 0.67, 0.31), (0, 0.681, 0.423)], [0.281, 0.246], 32)
for i in range(44):
    a = i * 2 * pi / 44
    limb(
        dog,
        "FB4F89",
        [
            (0.28 * cos(a), 0.67 + 0.28 * sin(a), 0.315),
            (0.248 * cos(a), 0.681 + 0.248 * sin(a), 0.417),
        ],
        [0.013, 0.013],
        6,
    )
ball(dog, gold, (0, 0.53, 0.554), (0.074, 0.081, 0.025))
ball(dog, "A75829", (0, 0.531, 0.576), (0.052, 0.061, 0.009))
ball(dog, "5FFFFD", (0, 0.531, 0.587), (0.035, 0.042, 0.01))
# A long bridge blends into two low, heavy folds of lip. The lower jaw
# sits behind them, with the teeth inside the closed muzzle.
form(neck, "494649", smooth_path([
    (-0.275, 0.064, 0.041, 0, 0.412),
    (-0.264, 0.103, 0.127, 0, 0.332),
    (-0.212, 0.159, 0.186, 0, 0.29),
    (-0.115, 0.158, 0.196, 0, 0.27),
    (-0.028, 0.135, 0.163, 0, 0.237),
    (0.064, 0.083, 0.089, 0, 0.199),
    (0.095, 0.036, 0.043, 0, 0.185),
]), 32)
jaw = pivot("Jaw", (0, -0.195, 0.218), neck)
teeth = pivot("BiteTeeth", (0, 0, 0), jaw)
ball(jaw, "353236", (0, -0.063, 0.113), (0.14, 0.049, 0.127), 24)
ball(jaw, "241D25", (0, -0.037, 0.126), (0.122, 0.031, 0.119))
ball(jaw, "C36474", (0, -0.02, 0.139), (0.078, 0.021, 0.077))

# Indent the nose surface so the rims catch light around the nostrils.
nose = []
for y, rx, rz, _, z in smooth_path([
    (-0.177, 0.03, 0.028, 0, 0.453),
    (-0.15, 0.088, 0.057, 0, 0.459),
    (-0.097, 0.109, 0.064, 0, 0.453),
    (-0.063, 0.086, 0.048, 0, 0.447),
    (-0.055, 0.041, 0.023, 0, 0.44),
], 6):
    ring = []
    for i in range(64):
        a = i * pi / 32
        x = rx * cos(a)
        r2 = ((abs(x) - 0.046) / 0.024) ** 2 + ((y + 0.126) / 0.018) ** 2
        inset = 0.028 * math.exp(-r2) if sin(a) > 0 else 0
        ring.append((x, y, z + rz * sin(a) - inset))
    nose.append(ring)
surface(neck, "211F24", nose)
curl(neck, "252125", [(0, -0.14, 0.516), (0, -0.175, 0.484),
                      (0, -0.215, 0.464), (0, -0.251, 0.443)],
     [0.003, 0.006, 0.005, 0.002])
for s in [-1, 1]:
    ball(neck, "0D0C11", (s * 0.046, -0.126, 0.488), (0.019, 0.013, 0.007))
    ball(teeth, "EADFD3", (s * 0.017, -0.022, 0.224), (0.015, 0.019, 0.011), 12)
    ball(teeth, "EADFD3", (s * 0.071, -0.012, 0.209), (0.016, 0.031, 0.015), 12)
    form(neck, "454144", smooth_path([
        (-0.304, 0.024, 0.028, s * 0.126, 0.358),
        (-0.286, 0.081, 0.095, s * 0.098, 0.351),
        (-0.232, 0.104, 0.152, s * 0.074, 0.326),
        (-0.143, 0.105, 0.155, s * 0.078, 0.315),
        (-0.082, 0.076, 0.116, s * 0.078, 0.294),
        (-0.048, 0.036, 0.071, s * 0.061, 0.276),
    ]), 24)
    for x, y, z in [(0.074, -0.184, 0.465), (0.111, -0.197, 0.46), (0.09, -0.219, 0.464)]:
        ball(neck, "29262C", (s * x, y, z), (0.004,) * 3, 8)

    # Let the warm lower lid blink with the eye.
    dog_eye = pivot("DogEye" + str(s), (s * 0.153, 0.041, 0.21), neck)
    dog_eye.rotation_euler.z = 0.44 * s
    ball(dog_eye, "34292C", (0, -0.008, 0), (0.057, 0.063, 0.024), 24)
    ball(dog_eye, "AE646A", (0, -0.022, 0.004), (0.048, 0.041, 0.024), 24)
    ball(dog_eye, "241C20", (0, 0.006, 0.012), (0.048, 0.046, 0.026), 24)
    ball(dog_eye, "684333", (0, 0.003, 0.021), (0.041, 0.04, 0.021), 24)
    ball(dog_eye, "171319", (0, 0.009, 0.027), (0.035, 0.034, 0.019), 24)
    ball(dog_eye, "FFF8EB", (-0.014, 0.024, 0.043), (0.01,) * 3, 12)
    ball(dog_eye, "FFDCAC", (0.018, -0.012, 0.041), (0.004,) * 3, 10)
    curl(dog_eye, "433B3D", [
        (-s * 0.052, -0.012, 0.019), (-s * 0.031, -0.057, 0.018),
        (s * 0.026, -0.054, 0.015), (s * 0.053, -0.006, 0.013),
    ], [0.004, 0.009, 0.008, 0.003])
    curl(neck, fur, [
        (s * 0.053, 0.087, 0.217), (s * 0.122, 0.097, 0.201),
        (s * 0.187, 0.099, 0.161), (s * 0.234, 0.058, 0.11),
    ], [0.008, 0.025, 0.022, 0.007])

    # Thin folded ears hang close to the cheeks and taper to uneven tips.
    ear = pivot("Ear" + str(s), (s * 0.207, 0.171, 0.02), neck)
    form(ear, dark, smooth_path([
        (-0.407 - s * 0.019, 0.009, 0.017, s * 0.091, 0.003),
        (-0.377, 0.023, 0.064, s * 0.099, -0.022),
        (-0.268, 0.041, 0.131, s * 0.118, -0.036),
        (-0.129, 0.046, 0.147, s * 0.106, 0.008),
        (-0.014, 0.049, 0.12, s * 0.073, 0.015),
        (0.04, 0.043, 0.075, s * 0.033, 0.008),
        (0.049, 0.019, 0.034, s * 0.024, 0),
    ]), 24)
    for j in [-1, 1]:
        paw = pivot(
            ("Fore" if j == 1 else "Hind") + str(s), (s * 0.142, 0.589, j * 0.321), dog
        )
        curl(
            paw,
            fur,
            [
                (0, 0.029, 0),
                (0, -0.222, -0.038 * j),
                (0, -0.39, -0.047),
                (0, -0.526, 0),
            ],
            [0.103, 0.079, 0.048, 0.054],
        )
        ball(paw, fur, (0, -0.527, 0.03), (0.085, 0.065, 0.112))
        for i in [-1, 0, 1]:
            ball(paw, "666060", (0.045 * i, -0.546, 0.091), (0.034, 0.041, 0.051), 12)
# Anchor the short, round nub just beyond the sweater's back seam.
tail = pivot("Tail", (0, 0.756, -0.456), dog)
limb(
    tail,
    fur,
    [
        (0, -0.037, 0.053),
        (0, 0, 0),
        (0, 0.046, -0.065),
        (0, 0.081, -0.104),
        (0, 0.104, -0.126),
        (0, 0.12, -0.141),
        (0, 0.127, -0.147),
    ],
    [0.061, 0.078, 0.072, 0.064, 0.055, 0.032, 0.004],
    20,
)

def scalp(x, z):
    """How high the skull or the hair's own cap stands here."""
    top = 0.2
    for cy, cz, rx, ry, rz in [(0.11, -0.123, 0.413, 0.385, 0.31), (0.03, -0.012, 0.336, 0.375, 0.315)]:
        left = 1 - (x / rx) ** 2 - ((z - cz) / rz) ** 2
        if left > 0:
            top = max(top, cy + ry * left ** 0.5)
    return top


def swept_hair(p, name):
    """His hair, on the floating spirit and on the body that lost it."""
    ball(p, hair, (0, 0.11, -0.123), (0.413, 0.385, 0.31))
    # Locks hug the skull from the hairline, then leave it as trailing
    # wisps that drift behind the floating head.
    # The original swept silhouette (up from the part, out over the ears,
    # flicking up at the ends), built from bundles of fine strands that
    # separate toward the tips instead of a few solid tubes.
    drift = hair_pivot(name, (0, 0.31, 0.05), p)
    shades = [hair, "211425", "2C1C2B"]
    for side in [-1, 1]:
        for j in range(10):
            z = 0.26 - j * 0.0383
            for k in range(6):
                o = (k - 2.5) / 2.5
                seed = j * 6 + k + (side > 0) * 61
                # Each strand takes its own path so the layers interleave
                # rather than stacking; ends gather into a few soft clumps.
                jy, jx, jz = 0.022 * sin(seed * 2.3), 0.03 * sin(seed * 1.3), 0.02 * sin(seed * 3.7)
                clump = (round((j + 1.5 * o) / 3.4) * 3.4 - j) * 0.0383
                reach = 0.8 + 0.2 * abs(sin(seed * 3.1))
                pts = []
                for q, (x, y, dz) in enumerate(
                    [(0, 0.31, 0), (0.152, 0.394, 0), (0.328, 0.314, 0), (0.381, 0.112, -0.031), (0.46, 0.08, -0.103), (0.491, 0.178, -0.122)]
                ):
                    f = q / 5
                    m = sin(pi * f)
                    tip = max(0, f - 0.5) * 2
                    pts.append(
                        (
                            side * (x + jx * m),
                            y + (0.05 * o + jy) * m * (1 - tip) + 0.025 * sin(seed) * tip,
                            z + dz + jz * m + clump * tip * 0.7,
                        )
                    )
                pts[-1] = tuple(a + (b - a) * reach for a, b in zip(pts[-2], pts[-1]))
                r = 0.85 + 0.3 * abs(sin(seed * 5.3))
                strand(drift, shades[seed % 3], pts, [r * v for v in (0.02, 0.034, 0.035, 0.03, 0.017, 0.0015)], 10)
        # Comb the crown over from the part, so neither scalp nor skullcap shows between the halves.
        for j in range(13):
            z = 0.205 - j * 0.0285
            for k in range(2):
                seed = j * 2 + k + (side > 0) * 37
                along = z + 0.017 * k
                pts = []
                for q in range(6):
                    x = -0.02 + 0.066 * q
                    drop = along - 0.018 * q * (q / 5) + 0.008 * sin(seed * 1.7 + q)
                    pts.append((side * x, scalp(x, drop) + 0.012 + 0.008 * sin(seed * 2.9 + q * 0.8), drop))
                r = 0.9 + 0.25 * abs(sin(seed * 4.1))
                strand(drift, shades[seed % 3], pts, [r * v for v in (0.024, 0.033, 0.036, 0.034, 0.026, 0.004)], 8)
        # Loose wisps fall from the part over the forehead.
        for k in range(2):
            strand(
                drift,
                "211425",
                [
                    (side * 0.02, 0.33, 0.27),
                    (side * (0.07 + 0.04 * k), 0.33, 0.33),
                    (side * (0.12 + 0.05 * k), 0.24 - 0.02 * k, 0.35),
                    (side * (0.15 + 0.06 * k), 0.13 - 0.03 * k, 0.335),
                    (side * (0.17 + 0.07 * k), 0.06 - 0.03 * k, 0.32),
                ],
                [0.012, 0.016, 0.014, 0.009, 0.001],
                8,
            )
        # Forelocks at the part, split into fine strands.
        for k in range(3):
            o = k - 1
            strand(
                drift,
                "352030" if k != 1 else hair,
                [
                    (0, 0.301, 0.274),
                    (side * 0.121, 0.342 + 0.012 * o, 0.291 - 0.01 * o),
                    (side * 0.241, 0.212 + 0.015 * o, 0.241 - 0.01 * o),
                    (side * 0.295, 0.144 + 0.02 * o, 0.201),
                    (side * (0.382 + 0.015 * o), 0.125 + 0.03 * o, 0.215),
                ],
                [0.015, 0.035, 0.03, 0.02, 0.001],
            )
    # Down the back from the crown to the nape, in two overlapping layers with loose ends.
    for layer, count in [(0, 19), (1, 18)]:
        for i in range(count):
            u = 2 * i / (count - 1) - 1
            seed = i + 40 * layer
            a = 1.62 * u
            long = (2.32 if layer == 0 else 2.05) + 0.12 * sin(seed * 2.7)
            pts = []
            for q in range(8):
                f = q / 7
                b = 0.1 + (long - 0.1) * f
                turn = a + 0.07 * sin(seed * 1.9 + 3 * f) * f
                out = 1.015 + 0.02 * layer + 0.09 * max(0, f - 0.7) / 0.3
                pts.append((0.413 * out * sin(b) * sin(turn), 0.11 + 0.385 * out * cos(b), -0.123 - 0.31 * out * sin(b) * cos(turn)))
            r = 0.9 + 0.25 * abs(sin(seed * 5.3))
            strand(drift, shades[seed % 3], pts, [r * v for v in (0.014, 0.034, 0.045, 0.05, 0.05, 0.045, 0.03, 0.002)], 8)


for guide in [True, False]:
    man = pivot("Guide" if guide else "Crownless", (1.24, 1.54 if guide else 0.571, 0))
    face(man, True)
    if guide:
        swept_hair(man, "Drift")
        form(
            man,
            "188E92",
            [
                (-0.57, 0.01, 0.01, 0, 0),
                (-0.398, 0.426, 0.207, 0, 0),
                (-0.286, 0.183, 0.18, 0, 0),
            ],
        )
        ball(man, teal, (0, -0.406, 0.194), (0.055,) * 3)
        for side in [-1, 1]:
            curl(
                man,
                gold,
                [
                    (side * 0.248, -0.332, 0.161),
                    (side * 0.137, -0.415, 0.198),
                    (0, -0.451, 0.181),
                ],
                [0.014, 0.012, 0.007],
            )
    else:
        for side in [-1, 1]:
            ball(man, gold, (side * 0.34, -0.126, 0.051), (0.027, 0.04, 0.026))

# The body he left behind, whole. Same height and frame as the girl, with elbows
# for gesturing. "Boy" wears the swept hair and the sprout on their own pivots, so one
# model plays him combed, bald, and mended.
boy = pivot("Boy", (3.2, 0, 2.4))
boy_head = pivot("BoyHead", (0, 1.45, 0), boy)
boy_head.scale = (1.17, 1.17, 1.13)
face(boy_head, True)
for side in [-1, 1]:
    ball(boy_head, gold, (side * 0.34, -0.126, 0.051), (0.027, 0.04, 0.026))
swept_hair(pivot("BoyHair", (0, 0, 0), boy_head), "BoyDrift")
sprout = pivot("BoySprout", (0.015, 0.385, 0.0), boy_head)
curl(sprout, "4E9A3C", [(0, -0.02, 0), (0.012, 0.07, 0.004), (-0.006, 0.15, 0.0)], [0.016, 0.013, 0.009])
for side, lift, reach in [(-1, 0.11, 0.115), (1, 0.145, 0.14)]:
    leaf = pivot("BoyLeaf" + str(side), (0, lift, 0), sprout)
    for c, w, d in [("6CC24A", 0.05, 0), ("B9F07A", 0.018, 0.012)]:
        curl(leaf, c, [(0, 0, d), (side * reach * 0.5, 0.055, 0.012 + d), (side * reach, 0.05, 0.01 + d)], [0.006, w, 0.001], 10)
limb(boy_head, "7E4530", [(0, -0.29, 0), (0, -0.36, 0)], [0.1, 0.11])


def folds(p, color, rows, n=9, depth=0.02):
    """A cloth sleeve around the body with a soft, uneven hem."""
    surface(p, color, [
        [(w * cos(a) * (1 + depth * cos(n * a)), y + 0.01 * sin(4 * a), z + d * sin(a) * (1 + depth * cos(n * a)))
         for a in (2 * pi * i / 72 for i in range(72))]
        for y, w, d, z in rows
    ])


# Plum trousers under a cream shirt, and the spirit's own teal and gold on top.
folds(boy, "3A2A4C", [(0.5, 0.2, 0.17, 0), (0.6, 0.262, 0.212, 0), (0.7, 0.26, 0.2, 0)])
folds(boy, "F3E3C3", smooth_path([
    (0.585, 0.293, 0.243, -0.01), (0.64, 0.3, 0.246, -0.01), (0.8, 0.277, 0.222, 0),
    (1.0, 0.262, 0.2, 0), (1.12, 0.235, 0.18, 0), (1.17, 0.13, 0.12, 0),
]))
folds(boy, "167F86", smooth_path([
    (0.66, 0.332, 0.272, -0.012), (0.72, 0.324, 0.266, -0.012), (0.88, 0.299, 0.243, 0),
    (1.04, 0.296, 0.225, 0), (1.13, 0.255, 0.198, 0), (1.17, 0.15, 0.14, 0),
]))
folds(boy, gold, [(0.657, 0.336, 0.276, -0.012), (0.679, 0.336, 0.276, -0.012)])
limb(boy, "6B3B2C", [(0, 0.79, 0), (0, 0.835, 0)], [0.001, 0.001])
folds(boy, "6B3B2C", [(0.775, 0.322, 0.264, -0.004), (0.832, 0.315, 0.257, -0.003)])
ball(boy, gold, (0.0, 0.803, 0.262), (0.05, 0.038, 0.016))
ball(boy, "6B3B2C", (0.0, 0.803, 0.272), (0.03, 0.02, 0.012))
# The open front of the vest shows a stripe of shirt between two gold edges.
limb(boy, "F3E3C3", [(0, 1.12, 0.176), (0, 1.0, 0.212), (0, 0.86, 0.226)], [0.075, 0.056, 0.02], 12)
for side in [-1, 1]:
    curl(boy, gold, [(side * 0.098, 1.13, 0.19), (side * 0.06, 1.0, 0.247), (side * 0.012, 0.85, 0.262)], [0.012, 0.012, 0.01], 8)
# A short cowl, cut like the spirit's collar.
ball(boy, "0F6A73", (0, 1.13, 0.005), (0.273, 0.086, 0.222), 28)
ball(boy, "22A6A2", (0, 1.158, 0.012), (0.228, 0.063, 0.194), 28)
ball(boy, teal, (0, 1.093, 0.224), (0.042,) * 3)
for side in [-1, 1]:
    curl(boy, gold, [(side * 0.22, 1.128, 0.139), (side * 0.115, 1.091, 0.209), (0, 1.07, 0.23)], [0.012, 0.011, 0.007], 8)
for side, label in [(-1, "BoyNear"), (1, "BoyFar")]:
    leg = pivot(label + "Leg", (side * 0.128, 0.6, 0), boy)
    limb(leg, "3A2A4C", [(0, 0.04, 0), (0, -0.18, 0), (0, -0.36, 0.0)], [0.125, 0.11, 0.098], 14)
    limb(leg, "56406C", [(0, -0.335, 0), (0, -0.375, 0)], [0.108, 0.108], 14)
    boot = pivot(label + "Boot", (0, -0.35, 0), leg)
    limb(boot, "905039", [(0, 0.03, 0), (0, -0.09, 0)], [0.066, 0.062], 12)
    limb(boot, "2B5C57", [(0, -0.06, 0), (0, -0.19, 0)], [0.083, 0.088], 14)
    ball(boot, "2B5C57", (0, -0.192, 0.052), (0.096, 0.075, 0.146), 20)
    ball(boot, "22333F", (0, -0.224, 0.055), (0.101, 0.026, 0.152), 20)
    limb(boot, gold, [(0, -0.062, 0), (0, -0.083, 0)], [0.09, 0.091], 14)
    arm = pivot(label + "Arm", (side * 0.27, 1.075, 0), boy)
    limb(arm, "F3E3C3", [(0, 0.03, 0), (side * 0.028, -0.09, 0.0), (side * 0.036, -0.185, 0.0), (side * 0.036, -0.205, 0)], [0.07, 0.092, 0.09, 0.074], 14)
    limb(arm, "DDBE8E", [(side * 0.035, -0.17, 0), (side * 0.036, -0.2, 0)], [0.096, 0.094], 14)
    fore = pivot(label + "Fore", (side * 0.036, -0.185, 0), arm)
    limb(fore, "905039", [(0, 0.02, 0), (0, -0.09, 0.008), (0, -0.18, 0.012)], [0.06, 0.055, 0.047], 12)
    limb(fore, "0F6A73", [(0, -0.118, 0.01), (0, -0.168, 0.012)], [0.058, 0.057], 12)
    limb(fore, gold, [(0, -0.166, 0.012), (0, -0.177, 0.012)], [0.06, 0.06], 12)
    ball(fore, "905039", (0, -0.226, 0.02), (0.062, 0.068, 0.066))
    ball(fore, "905039", (-side * 0.045, -0.212, 0.05), (0.028, 0.036, 0.028), 12)
    for j in range(3):
        ball(fore, "9A5840", (side * (0.03 - 0.03 * j), -0.27, 0.036), (0.022, 0.03, 0.026), 10)

# The branch before and after its lodger: warm wood and plain leaves, in the staff's frame.
branch = pivot("Branch", (4.6, 1, 2.4))
limb(branch, "A86031", path, [0.048, 0.039, 0.048, 0.061, 0.039, 0.011], 8, False)
limb(branch, "C98A52", [(x - 0.037, y, z) for x, y, z in path], [0.008] * 6, 6)
limb(branch, "CF8651", [path[3], (0.02, 0.538, 0.481), (0.02, 0.622, 0.431)], [0.046, 0.021, 0.004])
for i in range(3):
    limb(branch, ("5E9A3E", "7DB84C", "4C8538")[i], [
        path[4], (-0.024, 0.643 + 0.068 * i, 0.847 - i * 0.122), (0, 0.62 + 0.12 * i, 0.943 - i * 0.185),
    ], [0.008, 0.043, 0.002])

# Hand props for the scenes. Each sits at its own origin, ready to be held.
razor = pivot("Razor", (5.6, 1, 2.4))
limb(razor, "7A3F2B", [(0, -0.16, 0), (0, 0.02, 0)], [0.018, 0.022], 10)
limb(razor, gold, [(0, 0.01, 0), (0, 0.04, 0)], [0.026, 0.026], 10)
surface(razor, "DDF3FF", [[(x, y, z) for x, z in ((-0.012, -0.012), (0.012, -0.012), (0.004, 0.085), (-0.004, 0.085))] for y in (0.04, 0.24)], False)
comb = pivot("Comb", (6.1, 1, 2.4))
limb(comb, "E8B25A", [(-0.11, 0, 0), (0.11, 0, 0)], [0.02, 0.02], 10)
for i in range(9):
    limb(comb, "FFDB94", [(-0.096 + i * 0.024, 0, 0), (-0.096 + i * 0.024, -0.085, 0)], [0.008, 0.004], 6)
bird = pivot("Bird", (6.6, 1, 2.4))
ball(bird, "2D6FB8", (0, 0.075, 0), (0.07, 0.066, 0.092))
ball(bird, "FFD37A", (0, 0.055, 0.03), (0.055, 0.047, 0.066))
ball(bird, "3B86D6", (0, 0.155, 0.055), (0.056, 0.054, 0.054))
limb(bird, "FF9A3C", [(0, 0.15, 0.1), (0, 0.143, 0.147)], [0.018, 0.001], 8)
limb(bird, "1E4E8C", [(0, 0.08, -0.07), (0, 0.11, -0.19)], [0.034, 0.02], 8)
for side in [-1, 1]:
    ball(bird, ink, (side * 0.036, 0.168, 0.09), (0.013, 0.015, 0.011), 10)
    ball(bird, "FFFFFF", (side * 0.038, 0.174, 0.099), (0.005,) * 3, 6)
    limb(bird, "FF9A3C", [(side * 0.022, 0.025, 0), (side * 0.024, -0.005, 0.01)], [0.006, 0.006], 6)
    wing = pivot("BirdWing" + str(side), (side * 0.058, 0.098, 0.01), bird)
    ball(wing, "1E4E8C", (side * 0.012, -0.018, -0.03), (0.02, 0.043, 0.082), 14)

tower = pivot("Sentinel", (4.13, 0, 0))
# The sentinel faces local +Z. Keep the shell and the exposed seed at
# opposite ends of the silhouette, even when seen nearly side-on.
wood, heartwood, bronze, edge = "46253A", "934845", "BC7C38", "FFE4A1"
form(
    tower,
    wood,
    [
        (0.32, 0.28, 0.34, 0, -0.08),
        (0.82, 0.42, 0.45, 0, -0.07),
        (1.42, 0.49, 0.48, 0, -0.04),
        (1.73, 0.31, 0.28, 0, -0.02),
    ],
    10,
)
ball(tower, ink, (0, 1.76, 0.12), (0.41, 0.39, 0.39), 24)
# A flared brow shelters the eyes.
form(
    tower,
    "28435A",
    [
        (1.94, 0.49, 0.47, 0, 0.15),
        (2.04, 0.46, 0.42, 0, 0.12),
        (2.19, 0.24, 0.23, 0, -0.05),
        (2.22, 0.06, 0.1, 0, -0.10),
    ],
    12,
)
for side in [-1, 1]:
    ball(tower, "FFE282", (side * 0.195, 1.792, 0.456), (0.077, 0.104, 0.049))
    curl(
        tower,
        gold,
        [(0, 1.9, 0.618), (side * 0.28, 1.975, 0.527), (side * 0.475, 2.017, 0.15)],
        [0.036, 0.033, 0.016],
    )
    curl(
        tower,
        bronze,
        [
            (side * 0.3, 1.99, 0.08),
            (side * 0.48, 2.18, -0.1),
            (side * 0.54, 2.39, -0.27),
        ],
        [0.132, 0.084, 0.006],
        8,
    )
    for i in range(3):
        curl(
            tower,
            ["327469", "77AB64", "BDD967"][i],
            [
                (side * 0.13, 2.12, -0.13),
                (side * (0.28 - i * 0.06), 2.21 + i * 0.035, -0.32),
                (side * (0.34 - i * 0.11), 2.12 + i * 0.17, -0.64 + i * 0.09),
            ],
            [0.04, 0.094, 0.002],
            7,
        )
    # Wide roots brace the body when the stone fists strike.
    for z in [-0.25, 0.24]:
        x = side * 0.225
        limb(tower, wood, [(x, 0.67, z * 0.55), (x, 0.12, z)], [0.14, 0.18], 9)
        ball(tower, "533442", (x, 0.103, z), (0.21, 0.137, 0.249))
    fist = pivot("Fist" + str(side), (side * 0.45, 1.32, -0.02), tower)
    limb(fist, heartwood, [(0, 0, 0), (side * 0.12, -0.84, 0.12)], [0.19, 0.135], 9)
    for h, r, c in [
        (-0.55, 0.226, bronze),
        (-0.68, 0.25, "27384A"),
        (-0.8, 0.28, gold),
    ]:
        limb(
            fist,
            c,
            [(side * 0.12, h, 0.12), (side * 0.12, h - 0.129, 0.14)],
            [r, r + 0.02],
            8,
            False,
        )
    form(
        fist,
        "50314A",
        [
            (-1.26, 0.23, 0.24, side * 0.12, 0.18),
            (-1.16, 0.314, 0.31, side * 0.12, 0.18),
            (-0.93, 0.316, 0.32, side * 0.12, 0.15),
            (-0.85, 0.24, 0.24, side * 0.12, 0.15),
        ],
        8,
    )

# Nested, convex kite shield with a pale raised rim and branching ribs.
shell = pivot("Shell", (0, 0, 0), tower)
for c, inset, depth in [
    ("192537", 0, 0),
    (bronze, 0.016, 0.064),
    (edge, 0.053, 0.098),
    ("244763", 0.094, 0.123),
]:
    form(
        shell,
        c,
        [
            (0.055 + inset, 0.055, 0.043, 0, 0.64 + depth),
            (0.36 + inset, 0.525 - inset, 0.144, 0, 0.69 + depth),
            (1.15, 0.786 - inset, 0.27, 0, 0.652 + depth),
            (1.49 - inset, 0.675 - inset, 0.182, 0, 0.60 + depth),
            (1.635 - inset, 0.04, 0.04, 0, 0.67 + depth),
        ],
        12,
    )
for side in [-1, 1]:
    for y in [0.6, 0.91, 1.19]:
        curl(
            shell,
            "8AC1CC",
            [
                (0, y, 1.013),
                (side * 0.31, y + 0.104, 0.978),
                (side * 0.58, y + 0.193, 0.854),
            ],
            [0.041, 0.029, 0.011],
            8,
        )
    for y in [0.49, 0.89, 1.29]:
        ball(
            shell,
            edge,
            (side * (0.42 if y < 0.6 else 0.59), y, 0.872),
            (0.046,) * 3,
            10,
        )
limb(
    shell,
    gold,
    [(0, 0.16, 0.82), (0, 0.938, 1.044), (0, 1.574, 0.805)],
    [0.021, 0.088, 0.035],
    8,
)
for c, dz, scale in [(edge, 0, 1), ("1A3452", 0.06, 0.71)]:
    form(
        shell,
        c,
        [
            (0.96 - 0.32 * scale, 0.01, 0.01, 0, 1.058 + dz),
            (1.006, 0.25 * scale, 0.12, 0, 1.064 + dz),
            (0.96 + 0.32 * scale, 0.01, 0.01, 0, 1.058 + dz),
        ],
        4,
    )

# A warm, beating seed held in a cup of split bark at the unarmored back.
seed = pivot("Seed", (0, 1.17, -0.606), tower)
ball(seed, "981E4E", (0, 0, 0), (0.324, 0.397, 0.32), 20)
ball(seed, "FF365B", (0, 0, -0.103), (0.317, 0.338, 0.283), 20)
for side in [-1, 1]:
    ball(seed, "FFB245", (side * 0.23, 0.026, -0.202), (0.111, 0.213, 0.172))
    ball(seed, "FFF2A0", (side * 0.295, 0.05, -0.219), (0.064, 0.127, 0.085))
    for up in [-1, 1]:
        curl(
            tower,
            heartwood,
            [
                (side * 0.25, 1.19 + up * 0.47, -0.19),
                (side * 0.218, 1.15 + up * 0.358, -0.6),
                (side * 0.18, 1.17 + up * 0.22, -0.956),
            ],
            [0.141, 0.092, 0.008],
            9,
        )

# A squat, spring-loaded tree frog with a leaf crest and sticky toes.
frog = pivot("Leafback", (-3.24, 0, 0))
ball(frog, "126356", (0, 0.35, -0.03), (0.43, 0.31, 0.48))
ball(frog, "98BF48", (0, 0.51, 0.19), (0.5, 0.29, 0.35))
ball(frog, "FFCA66", (0, 0.37, 0.237), (0.433, 0.17, 0.32))
curl(
    frog,
    ink,
    [(-0.3, 0.466, 0.48), (0, 0.429, 0.55), (0.3, 0.466, 0.48)],
    [0.005, 0.014, 0.005],
)
for s in [-1, 1]:
    ball(frog, "5C9F41", (s * 0.287, 0.72, 0.214), (0.187, 0.187, 0.184))
    ball(frog, "FF993E", (s * 0.287, 0.733, 0.309), (0.138, 0.148, 0.122))
    ball(frog, ink, (s * 0.287, 0.733, 0.416), (0.065, 0.113, 0.035))
    ball(frog, milk, (s * 0.303, 0.798, 0.449), (0.029, 0.031, 0.012), 8)
    thigh = pivot("Haunch" + str(s), (s * 0.29, 0.339, -0.191), frog)
    ball(thigh, "499046", (s * 0.126, -0.04, 0.091), (0.18, 0.189, 0.29))
    curl(
        thigh,
        "ADE34B",
        [
            (s * 0.093, -0.08, 0.2),
            (s * 0.23, -0.18, -0.221),
            (s * 0.254, -0.287, 0.019),
        ],
        [0.118, 0.081, 0.047],
    )
    hand = pivot("Reach" + str(s), (s * 0.25, 0.373, 0.24), frog)
    limb(
        hand,
        "5AA648",
        [(0, 0, 0), (s * 0.06, -0.14, -0.05), (s * 0.051, -0.316, 0.118)],
        [0.076, 0.071, 0.044],
    )
    for j in [-1, 0, 1]:
        ball(
            hand,
            "FF9E45",
            (s * 0.051 + j * 0.059, -0.329, 0.168 - abs(j) * 0.04),
            (0.038, 0.033, 0.093),
            8,
        )
    for j in range(3):
        curl(
            frog,
            "54CE74",
            [
                (0, 0.52, -0.07),
                (s * 0.13, 0.703, -0.22),
                (s * (0.14 + j * 0.114), 0.94 - j * 0.12, -0.52),
            ],
            [0.057, 0.109, 0.001],
        )

# The element carriers live in their own module beside the elemental gear.
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
import elemental_foes

elemental_foes.build(pivot, ball, limb, curl, surface)


def finish_meshes(objects):
    for obj, (verts, faces, colors, shading) in objects.items():
        mesh = bpy.data.meshes.new(obj.name + "Mesh")
        mesh.from_pydata(verts, [], faces)
        attr = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
        for v, c in zip(attr.data, colors):
            v.color = c
        for f, smooth in zip(mesh.polygons, shading):
            f.use_smooth = smooth
        child = bpy.data.objects.new(obj.name + "Paint", mesh)
        bpy.context.collection.objects.link(child)
        child.parent = obj


finish_meshes(parts)
out = Path(__file__).resolve().parents[2] / "public/assets/models/cast.glb"
bpy.ops.export_scene.gltf(
    filepath=str(out),
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_vertex_color="ACTIVE",
    export_all_vertex_colors=True,
)

# Export the alternate bind-pose meshes separately for studio inspection.
from elemental_forms import build

base_parts = set(parts)
forms = build(parts, dog, pivot, ball, limb, curl, surface)
finish_meshes({obj: data for obj, data in parts.items() if obj not in base_parts})
bpy.ops.object.select_all(action="DESELECT")
for root in forms:
    for obj in [root, *root.children_recursive]:
        obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out.with_name("forms.glb")), export_format="GLB",
    use_selection=True, export_yup=True, export_apply=True,
    export_vertex_color="ACTIVE", export_all_vertex_colors=True)
