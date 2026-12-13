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
    "4A2A52",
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
ball(head, hair, (0, 0.06, -0.098), (0.38, 0.401, 0.31))
head.scale = (1.17, 1.17, 1.13)
# Fine hair: many tapered locks instead of a few thick tubes. Locks live
# under their own pivots so the runtime can bend each strand from root to tip.
hair_roots = {}


def hair_pivot(name, at, parent):
    hair_roots[name] = Vector(at)
    return pivot(name, at, parent)


def strand(p, c, points, radii, n=8):
    o = hair_roots[p.name]
    curl(p, c, [tuple(Vector(q) - o) for q in points], radii, n)


def taper(r, k):
    """Radii for k knots: full near the root, thinning to a fine point."""
    return [r * (1 - (i / (k - 1)) ** 1.7) + 0.0008 for i in range(k)]


def wobble(i, f, a=1.0):
    return a * sin(f * 2.6 * pi + i * 1.93) * f


fringe = hair_pivot("Fringe", (0, 0.27, 0.2), head)
# Long, centre-parted hair falls past the cheeks and over the front of each
# shoulder to the waist, nearly straight with a soft wave at the ends.
for s in [-1, 1]:
    for j in range(15):
        d = j / 14
        # Bangs spring from the front of the beret band and fall over the brow.
        pts = [
            (s * (0.03 + 0.1 * d), 0.22 - 0.02 * d, 0.4 - 0.02 * d),
            (s * (0.14 + 0.08 * d), 0.14, 0.41 - 0.02 * d),
            (s * (0.22 + 0.08 * d), 0.04, 0.38 - 0.03 * d),
            (s * (0.3 + 0.04 * d), -0.06, 0.3 - 0.06 * d),
            (s * (0.345 + 0.04 * d), -0.2, 0.2 - 0.04 * d),
            (s * (0.36 + 0.1 * d), -0.4, 0.18 - 0.1 * d),
            (s * (0.36 + 0.12 * d + wobble(j, 0.75, 0.03)), -0.56 + 0.04 * d, 0.16 - 0.1 * d),
            (s * (0.38 + 0.13 * d + wobble(j, 1.0, 0.04)), -0.7 + 0.08 * d + 0.03 * sin(j * 2.1), 0.14 - 0.1 * d),
        ]
        strand(fringe, hair if j % 3 else "2A1B29", pts, taper(0.056 - 0.002 * (j % 4), 7))
    for j in range(3):
        strand(
            fringe,
            "5E4258",
            [
                (s * (0.1 + 0.04 * j), 0.25, 0.25 - 0.02 * j),
                (s * (0.28 + 0.02 * j), 0.1, 0.2),
                (s * (0.34 + 0.02 * j), -0.15, 0.18 - 0.02 * j),
                (s * (0.355 + 0.02 * j), -0.42, 0.21 - 0.03 * j),
                (s * (0.35 + 0.03 * j), -0.62 + 0.04 * j, 0.23 - 0.04 * j),
            ],
            taper(0.01, 5),
            6,
        )

# Fine strands over the back of the skull, from under the beret down into
# the mane, so the head reads as hair rather than a smooth shell.
for i in range(30):
    u = i / 29 * 2 - 1
    psi = pi + u * 1.55
    pts = []
    for t in [0.7, 1.05, 1.4, 1.75, 2.05, 2.3]:
        k = 1.03 + 0.012 * sin(i * 2.7 + t * 3)
        pts.append(
            (
                sin(t) * sin(psi) * 0.38 * k,
                0.06 + cos(t) * 0.401 * k,
                -0.098 + sin(t) * cos(psi) * 0.31 * k,
            )
        )
    curl(head, hair if i % 3 else "2A1B29", pts, [0.03, 0.04, 0.042, 0.04, 0.035, 0.025], 8)
mane = hair_pivot("Mane", (0, 1.47, -0.19), girl)


def jitter(i, k):
    """Deterministic pseudo-random in [-1, 1] so the locks look hand-placed."""
    return sin(i * 12.9898 + k * 78.233) * 43758.5453 % 1 * 2 - 1


# The mane is grouped into clumps: each clump shares a root, then its locks
# part and end at staggered lengths, so the hair reads as soft locks rather
# than a sheet of parallel strands. The silhouette flares toward the waist.
clumps = 6
for c_i in range(clumps):
    u = (c_i + 0.5) / clumps * 2 - 1
    clump_len = 1.0 - 0.12 * u * u + 0.14 * jitter(c_i, 1)
    for k_i in range(3):
        i = c_i * 3 + k_i
        spread = 0.035 * jitter(i, 2)
        length = clump_len + 0.12 * jitter(i, 3)
        dark = (i % 4 == 0)
        pts = []
        for q in range(7):
            f = q / 6
            pts.append(
                (
                    (u + spread) * (0.3 + 0.2 * f ** 1.1) + wobble(i, f, 0.04),
                    0.02 - 0.05 * u * u - length * f,
                    0.03 + 0.05 * (1 - abs(u)) - 0.44 * f ** 1.25 + 0.03 * sin(f * 2 * pi + i),
                )
            )
        # Each lock tip flicks outward on its own side.
        x, y, z = pts[-1]
        pts[-1] = (x * 1.1 + 0.03 * (1 if u + spread > 0 else -1), y + 0.03, z + 0.05)
        strand(
            mane,
            "2E1A33" if dark else hair,
            [(p[0], 1.47 + p[1], -0.19 + p[2]) for p in pts],
            taper(0.068 - 0.008 * (k_i % 2), 7),
        )
# Lilac sheen threaded through the top of the mane so the dark hair catches light.
for i in range(7):
    u = (i + 0.5) / 7 * 2 - 1
    pts = [
        (u * (0.32 + 0.12 * f) + wobble(i + 11, f, 0.05), 0.0 - 0.06 * u * u - 0.95 * f, 0.04 - 0.3 * f)
        for f in [q / 5 for q in range(6)]
    ]
    strand(mane, "A277B8", [(p[0], 1.47 + p[1], -0.19 + p[2]) for p in pts], taper(0.016, 6), 6)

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
form(head, "BD8252", [(0.144, 0.378, 0.376, 0, 0), (0.236, 0.398, 0.394, 0, 0)], 48)
for i in range(68):
    a = i * pi / 34
    curl(
        head,
        "DCA56E",
        [
            (0.371 * cos(a), 0.143, 0.367 * sin(a)),
            (0.389 * cos(a + 0.016), 0.178, 0.383 * sin(a + 0.016)),
            (0.393 * cos(a + 0.032), 0.222, 0.392 * sin(a + 0.032)),
            (0.382 * cos(a + 0.039), 0.241, 0.384 * sin(a + 0.039)),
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
fur, dark = "545467", "31303D"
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
ball(neck, fur, (0, 0, 0), (0.282, 0.265, 0.276), 32)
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
ball(neck, dark, (0, -0.146, 0.207), (0.197, 0.139, 0.208))
# Dark mouth lining, a hinged lower jaw, and tiny rounded teeth on both jaws.
ball(neck, "1B1826", (0, -0.2, 0.3), (0.13, 0.05, 0.1), 16)
jaw = pivot("Jaw", (0, -0.2, 0.27), neck)
ball(jaw, dark, (0, -0.035, 0.1), (0.12, 0.05, 0.11), 16)
for x in (-0.036, 0, 0.036):
    ball(neck, "FFF8F0", (x, -0.188, 0.385), (0.015, 0.02, 0.012), 8)
    ball(jaw, "FFF8F0", (x, 0.004, 0.122), (0.014, 0.019, 0.011), 8)
for s in [-1, 1]:
    ball(neck, "42404D", (s * 0.087, -0.117, 0.309), (0.115, 0.115, 0.119))
    ball(neck, "646277", (s * 0.127, 0.074, 0.211), (0.077, 0.044, 0.039))
    dog_eye = pivot("DogEye" + str(s), (s * 0.129, 0.004, 0.247), neck)
    dog_eye.rotation_euler.z = 0.38 * s
    eye(dog_eye, 0, 0, 0, 0.046)
    for i in range(3):
        ball(
            neck,
            "252535",
            (s * (0.078 + 0.027 * i), -0.151 + 0.027 * (i % 2), 0.422 - 0.005 * i),
            (0.006,) * 3,
            8,
        )
    ear = pivot("Ear" + str(s), (s * 0.22, 0.125, 0.007), neck)
    curl(
        ear,
        dark,
        [
            (0, 0, 0),
            (s * 0.074, -0.045, -0.022),
            (s * 0.088, -0.202, -0.047),
            (s * 0.062, -0.327, -0.091),
        ],
        [0.061, 0.113, 0.094, 0.018],
    )
    ear.scale = (0.92, 1.7, 1.14)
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
            ball(paw, "5D5C6D", (0.045 * i, -0.546, 0.091), (0.034, 0.041, 0.051), 12)
for side in [-1, 1]:
    ball(neck, "0A0B11", (side * 0.051, -0.074, 0.456), (0.021, 0.014, 0.012))
ball(neck, "615E6E", (-0.013, -0.034, 0.454), (0.034, 0.008, 0.007))
ball(neck, "171622", (0, -0.067, 0.416), (0.106, 0.069, 0.052))
ball(neck, "FD7493", (0, -0.237, 0.345), (0.057, 0.059, 0.036))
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

for guide in [True, False]:
    man = pivot("Guide" if guide else "Crownless", (1.24, 1.54 if guide else 0.571, 0))
    face(man, True)
    if guide:
        ball(man, hair, (0, 0.11, -0.123), (0.413, 0.385, 0.31))
        # Locks hug the skull from the hairline, then leave it as trailing
        # wisps that drift behind the floating head.
        # The original swept silhouette (up from the part, out over the ears,
        # flicking up at the ends), built from bundles of fine strands that
        # separate toward the tips instead of a few solid tubes.
        drift = hair_pivot("Drift", (0, 0.31, 0.05), man)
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
bug = pivot("Skitter", (2.63, 0, 0))
ball(bug, "601F50", (0, 0.383, 0), (0.422, 0.345, 0.393))
for i in range(11):
    a = i * 2 * pi / 11
    limb(
        bug,
        "CE385F",
        [
            (0.314 * cos(a), 0.399, 0.298 * sin(a)),
            (0.554 * cos(a), 0.792 + 0.179 * cos(i * 2), 0.548 * sin(a)),
        ],
        [0.108, 0.001],
        6,
        False,
    )
lamp = pivot("Lantern", (2.62, 2.02, 0))
ball(lamp, "FF773C", (0, 0, 0), (0.284, 0.319, 0.283))
form(
    lamp,
    "FF386C",
    [
        (0.045, 0.525, 0.525, 0, 0),
        (0.165, 0.509, 0.509, 0, 0),
        (0.345, 0.337, 0.337, 0, 0),
        (0.437, 0.048, 0.048, 0, 0),
    ],
)
form(lamp, gold, [(0.043, 0.531, 0.531, 0, 0), (0.093, 0.53, 0.53, 0, 0)])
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

for s in [-1, 1]:
    for j in range(3):
        # Tripod gait: the ankle folds under a raised knee on the return stroke.
        key = str(s) + "_" + str(j)
        hip = pivot("Coxa" + key, (s * 0.28, 0.29, (j - 1) * 0.18), bug)
        knee_at = (s * 0.23, 0.052, (j - 1) * 0.12)
        limb(hip, "A12C58", [(0, 0, 0), knee_at], [0.063, 0.047])
        shin = pivot("Shin" + key, knee_at, hip)
        ball(shin, "FF9154", (0, 0, 0), (0.054, 0.054, 0.054), 8)
        curl(
            shin,
            "3E193F",
            [(0, 0, 0), (s * 0.11, -0.14, 0), (s * 0.128, -0.34, 0.053)],
            [0.049, 0.045, 0.016],
            8,
        )

        # Separate tips let each arm trail the bell's contraction.
        arm = pivot(
            "Tendril" + key, (s * (0.088 + j * 0.133), 0.06, (j - 1) * 0.1), lamp
        )
        for k in range(3):
            reach = 0.246 + 0.044 * cos(j * 2.1)
            if k:
                arm = pivot("Curl" + str(k) + "_" + key, (0, -reach, 0), arm)
            limb(
                arm,
                ["FF793D", gold, "FFDA74"][k],
                [(0, 0, 0), (0, -reach - 0.013, 0)],
                [0.054 - 0.014 * k, 0.041 - 0.014 * k],
                8,
            )
        ball(arm, "FFF0AC", (0, -reach, 0), (0.032, 0.048, 0.032), 8)
    for p, x, y, z in [
        (bug, 0.162, 0.413, 0.361),
        (lamp, 0.111, -0.066, 0.253),
    ]:
        ball(p, "FFEC71", (s * x, y, z), (0.066, 0.097, 0.044))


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

# Paired petal wings and eyespots distinguish a diving moth from a drifting lantern.
moth = pivot("Orchid", (-3.19, 1.93, 0))
ball(moth, "432052", (0, -0.066, 0), (0.158, 0.373, 0.16))
ball(moth, "FFB650", (0, 0.14, 0.019), (0.215, 0.194, 0.19))
for s in [-1, 1]:
    ball(moth, ink, (s * 0.109, 0.16, 0.159), (0.072, 0.091, 0.052))
    ball(moth, milk, (s * 0.119, 0.188, 0.21), (0.022, 0.023, 0.018), 8)
    curl(
        moth,
        "FFE68A",
        [(s * 0.064, 0.26, 0), (s * 0.137, 0.45, 0), (s * 0.296, 0.495, 0.08)],
        [0.025, 0.016, 0.007],
    )
    ball(moth, gold, (s * 0.296, 0.495, 0.08), (0.041, 0.041, 0.041), 8)
    wing = pivot("Petal" + str(s), (s * 0.107, 0.049, 0), moth)
    for d in [-1, 1]:
        a = 1 if d > 0 else 0.74
        form(
            wing,
            "85348D" if d == 1 else "BB447E",
            sorted(
                [
                    (d * y * a, rx * a, rz, x * s * a, 0)
                    for y, x, rx, rz in [
                        (-0.1, 0.124, 0.09, 0.01),
                        (0.03, 0.291, 0.303, 0.066),
                        (0.219, 0.457, 0.317, 0.077),
                        (0.388, 0.566, 0.234, 0.048),
                        (0.509, 0.735, 0.019, 0.009),
                    ]
                ]
            ),
            14,
        )
        for j, (c, r) in enumerate(
            [("FF9B61", 0.139), ("49164F", 0.099), ("FFEB97", 0.049)]
        ):
            ball(
                wing,
                c,
                (s * 0.515 * a, d * 0.216 * a, 0.073 + 0.014 * j),
                (r * a, r * a, 0.019),
                12,
            )
    curl(
        wing,
        "FFB65E",
        [(0, 0, 0.03), (s * 0.256, 0.228, 0.057), (s * 0.734, 0.502, 0.01)],
        [0.036, 0.027, 0.008],
    )
    curl(
        wing,
        "F55388",
        [(s * 0.253, -0.14, 0), (s * 0.41, -0.381, 0), (s * 0.331, -0.644, 0)],
        [0.092, 0.06, 0.004],
    )

for obj, (verts, faces, colors, shading) in parts.items():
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

out = Path(__file__).resolve().parents[2] / "public/assets/models/cast.glb"
bpy.ops.export_scene.gltf(
    filepath=str(out),
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_vertex_color="ACTIVE",
    export_all_vertex_colors=True,
)
