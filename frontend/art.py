"""Parametric torus knot, painter's algorithm with a transported radial frame."""

from math import *


def point(t):
    return [
        (2 + 0.83 * cos(3 * t)) * cos(2 * t),
        (2 + 0.83 * cos(3 * t)) * sin(2 * t),
        1.12 * sin(3 * t),
    ]


def cross(a, b):
    return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]


def unit(a):
    return [x / hypot(*a) for x in a]


def surface(i, j):
    t = i * tau / 174 + 0.1
    u = j * tau / 28
    p = point(t)
    v = unit([b - a for a, b in zip(p, point(t + 0.001))])
    a = unit(cross(v, [0, 0, 1]))
    b = cross(a, v)
    x, y, z = [p[k] + 0.64 * (a[k] * cos(u) + b[k] * sin(u)) for k in range(3)]
    return 291 + 69 * x, 219 + 65 * y - 24 * z, 30 * y + 65 * z


faces = []
for i in range(174):
    for j in range(28):
        quad = [surface(i + a, j + b) for a, b in [(0, 0), (1, 0), (1, 1), (0, 1)]]
        faces.append(
            (
                sum(p[2] for p in quad) / 4,
                "M" + " ".join("%.1f,%.1f" % p[:2] for p in quad) + "Z",
            )
        )
with open("public/knot.svg", "w") as f:
    print(
        """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 650 445" fill="none"><g stroke="#b8e8d3" stroke-width=".8"><circle cx="301" cy="216" r="204" stroke-dasharray="4 6"/><path d="M30 348 572 77M50 100 605 345M300 0v441" stroke-dasharray="8 5"/><path d="M560 77h12l-6 10M593 345h12l-6-10"/></g><g font-family="Georgia" font-size="18" fill="#bde7ce" font-style="italic"><text x="581" y="76">y</text><text x="612" y="352">x</text><text x="312" y="18">z</text></g><g stroke-width=".85" stroke-linejoin="round">""",
        file=f,
    )
    for z, d in sorted(faces):
        v = min(1, max(0, (z + 140) / 290))
        print(
            '<path fill="rgb(%d,%d,%d)" stroke="rgb(%d,%d,%d)" d="%s"/>'
            % (
                12 + v * 14,
                56 + v * 40,
                52 + v * 25,
                47 + v * 148,
                133 + v * 114,
                116 + v * 87,
                d,
            ),
            file=f,
        )
    print("</g></svg>", file=f)
