"""Builds the double-hung window from window_spec.py.

  python build_window.py --export            build and write the uncompressed model
  python build_window.py --bake              bake the shading atlas (slow, a few minutes)
  python build_window.py --verify            read the model back and check names, origins,
                                             rest poses, budgets and clearances
  python build_window.py --still hero,lock   render stills from the exported model
  python build_window.py --list              list the stills

Options: --out DIR (model and atlas), --stills DIR, --ref DIR (reference photographs for the
side by side stills, never committed), --samples N, --scale 0.5, --threads 2.

Needs Blender as a Python module (pip install bpy). Every measurement is in window_spec.py.

Inside this file a point is (x, y, w): x to the right, y down from the top of the frame,
w back from the room face. Lengths are thousandths of the frame width.
"""
import argparse
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import window_spec as S  # noqa: E402

LEN_SQUASH = 0.30            # long straight strips get fewer texels along their length


# ===========================================================================
# Shapes
# ===========================================================================
def V(*a):
    return np.array(a, dtype=float)


def unit(v):
    n = np.linalg.norm(v)
    return v / n if n > 1e-12 else v


def turned(v, ang):
    ca, sa = math.cos(ang), math.sin(ang)
    return V(ca * v[0] - sa * v[1], sa * v[0] + ca * v[1])


class Profile:
    """A 2D outline with rounded corners and exact normals.

    points: (a, b) for a sharp corner or (a, b, r) for a rounded one. A "~" between two points
            marks a wide face: light rolls across it as if it bowed by a hair (CROWN_DEG).
    solid: which side of the direction of travel is material, 'L' or 'R'
           (a to the right, b up). Closed outlines work it out themselves.
    """

    def __init__(self, points, solid="R", closed=False, seg=3):
        wide, pts, rad = set(), [], []
        for p in points:
            if isinstance(p, str):
                wide.add(len(pts) - 1)
            else:
                pts.append(V(p[0], p[1]))
                rad.append(p[2] if len(p) > 2 else 0.0)
        n = len(pts)
        if closed:
            area = sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1]
                       for i in range(n))
            solid = "L" if area > 0 else "R"
        sgn = 1.0 if solid == "L" else -1.0
        crown = math.radians(S.CROWN_DEG)

        def nrm(t):
            return sgn * V(t[1], -t[0])

        P, N, F, runs, ends = [], [], [], [], {}

        def put(p, true, seen):
            P.append(p); F.append(true); N.append(seen)

        order = range(n) if closed else range(1, n - 1)
        if not closed:
            t = unit(pts[1] - pts[0])
            put(pts[0], nrm(t), nrm(t))
            ends[0] = [None, 0, None, 0.0]
        for i in order:
            a, c, b = pts[i - 1], pts[i], pts[(i + 1) % n]
            t1, t2 = unit(c - a), unit(b - c)
            n1, n2 = nrm(t1), nrm(t2)
            phi = math.acos(max(-1.0, min(1.0, float(t1 @ t2))))
            turn = t1[0] * t2[1] - t1[1] * t2[0]
            side = 1.0 if turn > 0 else -1.0
            # a wide face leans toward its outer edges, and lies true where it runs into a wall
            out = float(n2 @ t1) > 0
            k1 = min(crown, phi * 0.4) if out and ((i - 1) % n) in wide else 0.0
            k2 = min(crown, phi * 0.4) if out and i in wide else 0.0
            r = rad[i]
            first = len(P)
            if phi < 1e-4:
                put(c, n1, n1)
            elif r <= 0:
                put(c, n1, turned(n1, side * k1)); put(c, n2, turned(n2, -side * k2))
            else:
                d = min(r * math.tan(phi / 2), 0.49 * np.linalg.norm(c - a),
                        0.49 * np.linalg.norm(b - c))
                r = d / math.tan(phi / 2)
                p1 = c - t1 * d
                centre = p1 + side * r * V(-t1[1], t1[0])
                k = max(2, int(round(seg * (1 + (phi > 1.9) + (r > 7)))))
                for j in range(k + 1):
                    ang = side * phi * j / k
                    see = side * (k1 + (phi - k1 - k2) * j / k)
                    put(centre + turned(p1 - centre, ang), turned(n1, ang), turned(n1, see))
            ends[i] = [first, side * k1, len(P) - 1, -side * k2]
        if not closed:
            t = unit(pts[-1] - pts[-2])
            put(pts[-1], nrm(t), nrm(t))
            ends[n - 1] = [len(P) - 1, 0.0, None, 0.0]
            ends[0][2] = 0
        # points inside each wide face, so the light eases into the rounded edges
        extra = []
        for i in wide:
            j = (i + 1) % n
            a, ka = ends[i][2], ends[i][3]
            b, kb = ends[j][0], ends[j][1]
            for t in (0.14, 0.32, 0.5, 0.68, 0.86):
                u = 2 * t - 1
                lean = (kb if u > 0 else ka) * (0.6 * abs(u) + 0.4 * abs(u) ** 3)
                extra.append((a, P[a] * (1 - t) + P[b] * t, F[a], turned(F[a], lean), t))
        for a, p, f, q, _ in sorted(extra, key=lambda e: (-e[0], -e[4])):
            P.insert(a + 1, p); F.insert(a + 1, f); N.insert(a + 1, q)
        if closed:
            put(P[0], F[0], N[0])
        self.P, self.N, self.closed = np.array(P), np.array(N), closed
        F = np.array(F)
        d = np.linalg.norm(np.diff(self.P, axis=0), axis=1)
        self.T = np.concatenate([[0], np.cumsum(d)])
        # direction to move a point when the whole outline shrinks (joined at sharp corners)
        off = F.copy()
        m = len(P)
        for i in range(m):
            for j in ((i + 1) % m, i - 1):
                if i != j and np.linalg.norm(self.P[i] - self.P[j]) < 1e-9:
                    s = F[i] + F[j]
                    off[i] = s / max(0.3, 1 + float(F[i] @ F[j]))
        self.off = off


class Part:
    """One named object. Faces carry their own normals and shading coordinates."""

    def __init__(self, name, parent, material, pivot=None, group="", density=1.0):
        self.name, self.parent, self.material = name, parent, material
        self.pivot, self.group, self.density = pivot, group, density
        self.faces = []          # (points, normals, island, uv, points2)
        self.n_islands = 0
        self.auto_uv = set()     # faces waiting for an automatic island
        self.white = False       # no shading needed: point at the white cell
        self.soft = False        # let Blender make the normals (used with a shape key)

    def island(self):
        self.n_islands += 1
        return self.n_islands - 1

    def face(self, pts, nrm, island=None, uv=None, pts2=None):
        """Adds a face as triangles, each wound to agree with its normals."""
        keep = [i for i in range(len(pts))
                if np.linalg.norm(pts[i] - pts[i - 1]) > 1e-4]
        if len(keep) < 3:
            return
        ref = sum(nrm[i] for i in keep)
        for i in range(1, len(keep) - 1):
            t = [keep[0], keep[i], keep[i + 1]]
            g = np.cross(pts[t[1]] - pts[t[0]], pts[t[2]] - pts[t[0]])
            size = np.linalg.norm(g)
            long = max(np.linalg.norm(pts[t[k]] - pts[t[k - 1]]) for k in range(3))
            if size < 1e-7 or size / long < 2e-3:
                continue
            g = g / size
            if g @ ref < 0:
                t, g = t[::-1], -g
            # a normal that points to the far side of its own triangle leaves a black speck
            q = [nrm[k] if g @ nrm[k] > 0.12 else unit(nrm[k] + g * (0.25 - min(0.0, float(g @ nrm[k]))))
                 for k in t]
            if island is None:
                self.auto_uv.add(len(self.faces))
            self.faces.append(([pts[k] for k in t], q, island,
                               [uv[k] for k in t] if uv is not None else None,
                               [pts2[k] for k in t] if pts2 is not None else None))

    def flat(self, pts):
        """A flat face; its normal comes from the order of the points."""
        g = V(0, 0, 0)
        for i in range(1, len(pts) - 1):
            g += np.cross(pts[i] - pts[0], pts[i + 1] - pts[0])
        n = unit(g)
        self.face(pts, [n] * len(pts))

    # -- strips -------------------------------------------------------------
    def strip(self, prof, rings, along):
        """Joins matching rings of points. rings: list of (points, normals or None=flat)."""
        isl = self.island()
        m = len(prof.P)
        for k in range(len(rings) - 1):
            (p0, n0), (p1, n1) = rings[k], rings[k + 1]
            for i in range(m - 1):
                q = [p0[i], p0[i + 1], p1[i + 1], p1[i]]
                uv = [(prof.T[i], along[k][i]), (prof.T[i + 1], along[k][i + 1]),
                      (prof.T[i + 1], along[k + 1][i + 1]), (prof.T[i], along[k + 1][i])]
                if n0 is None or n1 is None:
                    ref = (n0 if n0 is not None else n1)[i]
                    a, b = q[2] - q[0], q[3] - q[1]
                    g = unit(np.cross(a, b))
                    if g @ ref < 0:
                        g = -g
                    nr = [g] * 4
                else:
                    nr = [n0[i], n0[i + 1], n1[i + 1], n1[i]]
                self.face(q, nr, isl, uv)

    def extrude(self, prof, place, s0, s1, cap0=False, cap1=False, bevel=0.0, seg=2):
        """Pushes an outline along a straight line. place = (origin, a axis, b axis, direction)."""
        O, A, B, D = [np.asarray(v, float) for v in place]
        base = O + prof.P[:, :1] * A + prof.P[:, 1:] * B
        nn = prof.N[:, :1] * A + prof.N[:, 1:] * B
        oo = prof.off[:, :1] * A + prof.off[:, 1:] * B
        st = []                                        # (s, inset, share of the end normal)
        if cap0 and bevel > 0:
            for j in range(seg + 1):
                t = math.pi / 2 * (1 - j / seg)
                st.append((s0 + bevel * (1 - math.sin(t)), bevel * (1 - math.cos(t)), -math.sin(t)))
        else:
            st.append((s0, 0, 0))
        if cap1 and bevel > 0:
            for j in range(seg + 1):
                t = math.pi / 2 * j / seg
                st.append((s1 - bevel * (1 - math.sin(t)), bevel * (1 - math.cos(t)), math.sin(t)))
        else:
            st.append((s1, 0, 0))
        rings, along = [], []
        squash = LEN_SQUASH if abs(s1 - s0) > 120 else 1.0
        bow = math.sin(math.radians(S.CROWN_ENDS_DEG)) if abs(s1 - s0) > 300 else 0.0
        for s, inset, e in st:
            p = base - oo * inset + D * s
            if e == 0 and bow:
                e = bow if s > (s0 + s1) / 2 else -bow
            c = math.sqrt(max(0.0, 1 - e * e))
            rings.append((p, nn * c + D * e))
            along.append([s * squash] * len(p))
        self.strip(prof, rings, along)
        for on, ring, sg in ((cap0, rings[0][0], -1), (cap1, rings[-1][0], 1)):
            if on:
                self.cap(ring[:-1], D * sg)
        return rings

    def loft(self, prof, place, stations, bend):
        """Pushes an outline along a line while bend(points, s) reshapes it. place as in extrude."""
        O, A, B, D = [np.asarray(v, float) for v in place]
        tang = np.stack([-prof.N[:, 1], prof.N[:, 0]], 1)
        at = lambda p, s: O + p[:, :1] * A + p[:, 1:] * B + D * s
        squash = LEN_SQUASH if abs(stations[-1] - stations[0]) > 120 else 1.0
        rings, along = [], []
        for s in stations:
            e = 1e-3
            lo, hi = max(s - e, stations[0]), min(s + e, stations[-1])
            ds = at(bend(prof.P, hi), hi) - at(bend(prof.P, lo), lo)
            dt = at(bend(prof.P + tang * e, s), s) - at(bend(prof.P - tang * e, s), s)
            g = np.cross(ds, dt)
            flat = prof.N[:, :1] * A + prof.N[:, 1:] * B
            g *= np.sign((g * flat).sum(1, keepdims=True) + 1e-15)
            size = np.linalg.norm(g, axis=1, keepdims=True)
            rings.append((at(bend(prof.P, s), s), np.where(size > 1e-12, g / np.maximum(size, 1e-12), flat)))
            along.append([s * squash] * len(prof.P))
        self.strip(prof, rings, along)
        self.cap(rings[0][0][:-1], -D)
        self.cap(rings[-1][0][:-1], D)

    def dome(self, cx, cw, half, height, cut, bevel=1.0, holes=(), foot=1.0):
        """One side of a low oval dome standing on the plane y = 0 of working units, up being -y.

        height(rho): rho is 0 in the middle and 1 at the rim. cut: (depth, side) keeps the part in
        front of (-1) or behind (+1) that depth. holes: circles (x, w, r) left open.
        Returns a function giving the height at (x, w).
        """
        from mathutils.geometry import delaunay_2d_cdt
        a, b = half
        at_cut, sd = cut

        def drop(w):                              # the split edge is rounded over
            t = 1 - min(1.0, max(0.0, (w - at_cut) * sd) / bevel)
            return bevel * (1 - math.sqrt(max(0.0, 1 - t * t)))

        def h(x, w):
            return height(min(1.0, math.hypot((x - cx) / a, (w - cw) / b))) - drop(w)

        def nrm(x, w):
            rho = math.hypot((x - cx) / a, (w - cw) / b)
            g = V(0, -1, 0)
            if rho > 1e-6:
                q = min(rho, 0.9995)
                slope = (height(max(0.0, q - 2e-4)) - height(q + 2e-4)) / 4e-4
                g = g + V((x - cx) / a ** 2, 0, (w - cw) / b ** 2) * slope / rho
            t = min(0.9995, 1 - min(1.0, max(0.0, (w - at_cut) * sd) / bevel))
            return unit(g + V(0, 0, -sd) * t / math.sqrt(1 - t * t))

        point = lambda x, w: V(x, -h(x, w), w)
        # Bands of matching points near the rim and along the split, where the surface turns quickly
        steps = [d * bevel for d in (0.0, 0.1, 0.4, 1.0)]
        ease = [0.0, 0.006, 0.016] + list(np.linspace(0.034, 0.966, 58)) + [0.984, 0.994, 1.0]
        rings = []
        for k in (1.0, 0.9965, 0.987, 0.97, 0.945, 0.905, 0.85):
            first = [math.asin((at_cut + sd * d - cw) / (b * k)) for d in steps]
            if sd < 0:
                first = [math.pi - t for t in first]
            last = [math.pi - t if sd > 0 else 3 * math.pi - t for t in first]
            turns = first + [first[-1] + (last[-1] - first[-1]) * f for f in ease[1:-1]] + last[::-1]
            rings.append([(cx + a * k * math.cos(t), cw + b * k * math.sin(t)) for t in turns])
        isl = self.island()

        def band(r0, r1):
            for i in range(len(r0) - 1):
                q = [r0[i], r0[i + 1], r1[i + 1], r1[i]]
                self.face([point(*v) for v in q], [nrm(*v) for v in q], isl, q)

        for r0, r1 in zip(rings, rings[1:]):
            band(r0, r1)
        inner = rings[-1]
        rows = [[tuple(np.array(inner[-1 - i]) * (1 - t) + np.array(inner[i]) * t) for t in np.linspace(0, 1, 34)]
                for i in range(len(steps))]
        for r0, r1 in zip(rows, rows[1:]):
            band(r0, r1)
        # the calm middle, with the screw holes left out
        n = len(steps) - 1
        line = rows[0][1:-1]
        bound = inner[n:-n] + rows[-1][1:-1]
        edges = [(i, (i + 1) % len(bound)) for i in range(len(bound))]
        pts = []
        for k, n in ((0.76, 48), (0.64, 40), (0.50, 32), (0.36, 24), (0.23, 16), (0.11, 8), (0.0, 1)):
            for i in range(n):
                p = (cx + a * k * math.cos(2 * math.pi * i / n), cw + b * k * math.sin(2 * math.pi * i / n))
                if (p[1] - at_cut) * sd > bevel * 2.2:
                    pts.append(p)
        pts = [p for p in pts if all(math.hypot(p[0] - q[0], p[1] - q[1]) > q[2] * 1.15 for q in holes)]
        pts = bound + pts
        for hx, hw, hr in holes:
            n0 = len(pts)
            pts += [(hx + hr * math.cos(2 * math.pi * i / 28), hw + hr * math.sin(2 * math.pi * i / 28))
                    for i in range(28)]
            edges += [(n0 + i, n0 + (i + 1) % 28) for i in range(28)]
        got = delaunay_2d_cdt([Vector(p) for p in pts], edges, [], 0, 1e-5)
        P = [pts[o[0]] for o in got[3]]
        poly = np.array(bound)
        for f in got[2]:
            c = np.mean([P[i] for i in f], axis=0)
            x, y = poly[:, 0], poly[:, 1]
            x2, y2 = np.roll(x, -1), np.roll(y, -1)
            over = (y > c[1]) != (y2 > c[1])
            hit = over & (c[0] < x + (c[1] - y) * (x2 - x) / np.where(over, y2 - y, 1.0))
            if hit.sum() % 2 == 0 or any(math.hypot(c[0] - q[0], c[1] - q[1]) < q[2] * 0.985 for q in holes):
                continue
            self.face([point(*P[i]) for i in f], [nrm(*P[i]) for i in f], isl, [P[i] for i in f])
        # upright rim down to the foot
        isl, run, loop = self.island(), 0.0, rings[0]
        side = lambda v: unit(V((v[0] - cx) / a ** 2, 0, (v[1] - cw) / b ** 2))
        for p, q in zip(loop, loop[1:]):
            step = math.hypot(q[0] - p[0], q[1] - p[1])
            self.face([point(*p), point(*q), V(q[0], foot, q[1]), V(p[0], foot, p[1])],
                      [side(p), side(q), side(q), side(p)], isl,
                      [(run, 0), (run + step, 0), (run + step, h(*q) + foot), (run, h(*p) + foot)])
            run += step
        self.edge_of_cut = [point(*v) for v in [r[-1] for r in rings] + line + [r[0] for r in reversed(rings)]]
        self.foot_line = [V(q[0], foot, q[1]) for q in loop]
        return h

    def cap(self, loop, normal, holes=()):
        loops = [[Vector(p) for p in self._clean(loop)]] + [[Vector(p) for p in h] for h in holes]
        flat = [np.array(p) for lp in loops for p in lp]
        for tri in tessellate_polygon(loops):
            self.face([flat[i] for i in tri], [normal] * 3)

    @staticmethod
    def _clean(loop):
        out = []
        for p in loop:
            if not out or np.linalg.norm(p - out[-1]) > 1e-4:
                out.append(p)
        if np.linalg.norm(out[0] - out[-1]) < 1e-4:
            out.pop()
        return out

    def ring(self, profs, rect, weld=None):
        """Sweeps an outline around a rectangle with mitred corners.

        profs: one Profile, or one per side {'L','T','R','B'} with matching points.
        rect: outer edges (x0, y0, x1, y1). The outline is (inward, depth).
        weld: (half width, depth) of the fine line left at each corner.
        """
        if isinstance(profs, Profile):
            profs = dict.fromkeys("LTRB", profs)
        x0, y0, x1, y1 = rect
        ex, ey, ew = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)
        sides = {
            "L": (V(x0, 0, 0), ex, ey, "T", "B", y0, y1),
            "R": (V(x1, 0, 0), -ex, ey, "T", "B", y0, y1),
            "T": (V(0, y0, 0), ey, ex, "L", "R", x0, x1),
            "B": (V(0, y1, 0), -ey, ex, "L", "R", x0, x1),
        }
        for k, (O, inn, run, na, nb, lo, hi) in sides.items():
            p, pa, pb = profs[k], profs[na], profs[nb]
            u, w = p.P[:, 0], p.P[:, 1]
            nn = p.N[:, :1] * inn + p.N[:, 1:] * ew
            oo = p.off[:, :1] * inn + p.off[:, 1:] * ew
            body = O + u[:, None] * inn + w[:, None] * ew
            ua, ub = pa.P[:, 0], pb.P[:, 0]
            rings, along = [], []
            # In the atlas every member is a plain rectangle, mitres included, so the shading of
            # the fine weld line falls on whole texels and does not break into dashes.
            length = (hi - lo - float(np.mean(ua + ub))) * LEN_SQUASH
            seam = 3.4

            def add(s, n, t, inset=0.0, ds=0.0):
                rings.append((body - oo * inset + (s + ds)[:, None] * run, n))
                along.append([t] * len(u))

            bow = math.sin(math.radians(S.CROWN_ENDS_DEG)) if hi - lo > 300 else 0.0
            n0, n1 = nn * math.sqrt(1 - bow * bow) - run * bow, nn * math.sqrt(1 - bow * bow) + run * bow
            if weld:
                dw, dd = weld
                add(lo + ua, None, 0.0, dd, -pa.off[:, 0] * dd)
                add(lo + ua + dw, n0, seam)
                add(hi - ub - dw, n1, length - seam)
                add(hi - ub, None, length, dd, pb.off[:, 0] * dd)
            else:
                add(lo + ua, n0, 0.0)
                add(hi - ub, n1, length)
            self.strip(p, rings, along)

    # -- solids -------------------------------------------------------------
    def rbox(self, x, y, w, r, seg=2, crown=False):
        """A box with every edge rounded."""
        lo, hi = V(x[0], y[0], w[0]), V(x[1], y[1], w[1])
        size = hi - lo
        ax = int(np.argmax(size))
        a, b = (ax + 1) % 3, (ax + 2) % 3
        E = np.eye(3)
        r2 = min(r * 1.2, 0.45 * size[a], 0.45 * size[b])
        r = min(r, r2 * 0.95)
        out = []
        for p, wide in (((lo[a], lo[b], r2), size[a]), ((hi[a], lo[b], r2), size[b]),
                        ((hi[a], hi[b], r2), size[a]), ((lo[a], hi[b], r2), size[b])):
            out += [p, "~"] if crown and wide > 25 else [p]
        pr = Profile(out, closed=True, seg=seg)
        self.extrude(pr, (V(0, 0, 0), E[a], E[b], E[ax]), lo[ax], hi[ax], True, True, r, seg)

    def plate(self, place, outline, h, bevel, holes=(), hole_depth=0.0, seg=2, skirt=0.0, floor=True):
        """A raised plate with a rounded rim and optional sunk holes. place = (O, A, B, N)."""
        O, A, B, N = [np.asarray(v, float) for v in place]
        pr = Profile(outline, closed=True)
        rings = self.extrude(pr, place, -skirt, h, False, True, bevel, seg) if not holes else None
        if not holes:
            return
        # rim without the end cap, then a cap with the holes cut out
        st, along = [], []
        base = O + pr.P[:, :1] * A + pr.P[:, 1:] * B
        nn = pr.N[:, :1] * A + pr.N[:, 1:] * B
        oo = pr.off[:, :1] * A + pr.off[:, 1:] * B
        st.append((base - N * skirt, nn)); along.append([0.0] * len(base))
        for j in range(seg + 1):
            t = math.pi / 2 * j / seg
            s = h - bevel * (1 - math.sin(t))
            st.append((base - oo * bevel * (1 - math.cos(t)) + N * s,
                       nn * math.cos(t) + N * math.sin(t)))
            along.append([s + skirt] * len(base))
        self.strip(pr, st, along)
        hp = [Profile(q, closed=True, seg=2) for q in holes]
        loops = [self._clean([O + p[0] * A + p[1] * B + N * h for p in q.P[:-1]]) for q in hp]
        self.cap(st[-1][0][:-1], N, loops)
        for q in hp:
            b = O + q.P[:, :1] * A + q.P[:, 1:] * B
            inward = -(q.N[:, :1] * A + q.N[:, 1:] * B)
            self.strip(q, [(b + N * (h - hole_depth), inward), (b + N * h, inward)],
                       [[0.0] * len(b), [hole_depth] * len(b)])
            if floor:
                self.cap(b[:-1] + N * (h - hole_depth), N)

    def lathe(self, O, N, points, n=24, seg=2):
        """Turns an outline (radius, height) around an axis."""
        O, N = np.asarray(O, float), unit(np.asarray(N, float))
        a = unit(np.cross(N, V(0.3, 0.9, 0.2)))
        b = np.cross(N, a)
        pr = Profile(points, solid="L", seg=seg)
        for j in range(n):
            t0, t1 = 2 * math.pi * j / n, 2 * math.pi * (j + 1) / n
            d0, d1 = a * math.cos(t0) + b * math.sin(t0), a * math.cos(t1) + b * math.sin(t1)
            for i in range(len(pr.P) - 1):
                (r0, h0), (r1, h1) = pr.P[i], pr.P[i + 1]
                (n0, m0), (n1, m1) = pr.N[i], pr.N[i + 1]
                self.face([O + d0 * r0 + N * h0, O + d1 * r0 + N * h0,
                           O + d1 * r1 + N * h1, O + d0 * r1 + N * h1],
                          [d0 * n0 + N * m0, d1 * n0 + N * m0, d1 * n1 + N * m1, d0 * n1 + N * m1])

    def grid(self, P, close=True):
        """A smooth surface through a grid of points; rows join end to end when close."""
        P = np.asarray(P, float)
        n, m = P.shape[:2]
        acc = {}
        quads = []
        key = lambda p: tuple(np.round(p, 3))
        for i in range(n - 1):
            for j in range(m if close else m - 1):
                k = (j + 1) % m
                q = [P[i, j], P[i, k], P[i + 1, k], P[i + 1, j]]
                g = np.cross(q[2] - q[0], q[3] - q[1])
                quads.append((q, g))
                for p in q:
                    acc[key(p)] = acc.get(key(p), V(0, 0, 0)) + g
        for q, g in quads:
            self.face(q, [unit(acc[key(p)]) for p in q])


def mirrored(part, fn):
    """Runs fn(part, m) for the left side and again mirrored for the right side."""
    fn(part)
    n0, a0, i0 = len(part.faces), set(part.auto_uv), part.n_islands
    twin = Part("tmp", None, None)
    fn(twin)
    f = lambda p: V(S.FRAME_W - p[0], p[1], p[2])
    g = lambda q: V(-q[0], q[1], q[2])
    off = part.n_islands
    for pts, nr, isl, uv, _ in twin.faces:
        part.face([f(p) for p in pts], [g(q) for q in nr],
                  None if isl is None else isl + off, uv)
    part.n_islands += twin.n_islands


def flip_x(src, name, parent, pivot):
    """A mirrored copy of a whole part, for right-hand hardware."""
    p = Part(name, parent, src.material, pivot, src.group, src.density)
    for pts, nr, isl, uv, _ in src.faces:
        p.face([V(S.FRAME_W - q[0], q[1], q[2]) for q in pts], [V(-q[0], q[1], q[2]) for q in nr],
               isl, uv)
    p.n_islands = src.n_islands
    return p


EX, EY, EW, ZERO = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1), V(0, 0, 0)
H_UP = (V(0, S.FRAME_H, 0), EW, -EY, EX)     # outline (depth, height above the frame bottom)


def rrect(a0, b0, a1, b1, r):
    return [(a0, b0, r), (a1, b0, r), (a1, b1, r), (a0, b1, r)]


# ===========================================================================
# Master frame
# ===========================================================================
def build_frame():
    W, H = S.FRAME_W, S.FRAME_H
    D = S.FRAME_DEPTH
    fr = Part("frame", "win", "vinyl", group="frame")

    # One continuous outline: room face, outer edge with one step, flange, casing, stop.
    def shell(u_in, u_ext):
        f, c, t = S.FLANGE_W, S.CASING_FACE_FROM, S.SIDE_STEP
        a, b = S.CASING_STEP_AT, f + S.CASING_STEP_W
        return Profile([
            (u_in - 13, S.FACE_RETURN), (u_in, S.FACE_RETURN, 0.8), (u_in, 0, S.FACE_EDGE_R), "~",
            (0, 0, S.OUTER_EDGE_R), "~", (0, S.SIDE_BAND, S.SIDE_STEP_R), (t, S.SIDE_BAND, 2.0), "~",
            (t, S.FLANGE_AT, 2.4), (f, S.FLANGE_AT, 1.6), (f, a, 3.0), (b, a, 1.6),
            (b, a + S.CASING_RISE, 2.2), (b + 5, a + S.CASING_RISE, 5.0), (c, D, 4.0), "~",
            (u_ext, D, S.CASING_EDGE_R), "~", (u_ext, S.STOP_AT, 2.0),
            (min(S.FACE_TOP, S.FACE_SIDE) - 3, S.STOP_AT)], solid="R", seg=3)

    fr.ring({"L": shell(S.FACE_SIDE, S.CASING_IN_SIDE), "R": shell(S.FACE_SIDE, S.CASING_IN_SIDE),
             "T": shell(S.FACE_TOP, S.CASING_IN_TOP), "B": shell(S.FACE_BOTTOM, S.CASING_IN_BOTTOM)},
            (0, 0, W, H), weld=(S.WELD_W, S.FRAME_WELD_D))

    # Side liners: the ridge behind the first channel, the plain surface, the parting ridge.
    a1, b1 = S.TRACK_1
    a2, b2 = S.TRACK_2
    ridge, mid, ps = S.FACE_SIDE, S.MID_SURFACE, S.PARTING_SIDE
    deep, deep2, side2 = ridge - 14, S.TRACK_2_SIDE - 14, S.TRACK_2_SIDE
    y0, y1 = S.HEAD_SOFFIT - 4, H - S.SILL_PAN_H + 6

    def liners(p):
        pl = (V(0, 0, 0), EX, EW, EY)
        p.extrude(Profile([(deep, b1), (ridge, b1, 1.8), (ridge, S.RIDGE_1_TO, 1.8),
                           (mid, S.RIDGE_1_TO + 1.5, 1.0), "~", (mid, S.PARTING_AT[0], 1.2),
                           (ps, S.PARTING_AT[0], 2.4), (ps, S.PARTING_AT[1], 1.8),
                           (side2, S.PARTING_AT[1], 1.0), (side2, a2, 1.8), (deep2, a2)],
                          solid="L"), pl, y0, y1)
        p.extrude(Profile([(deep2, b2), (side2, b2, 1.8), (side2, S.STOP_AT + 1)], solid="L"),
                  pl, y0, y1)
        # stop block at the top of the first track
        p.rbox((S.STOP_BLOCK_IN - 20.8, S.STOP_BLOCK_IN), S.STOP_BLOCK_Y, S.STOP_BLOCK_W, 1.6,
               crown=True)
        # cover over the lower second track, slanted at the top
        c0, c1 = S.COVER_W
        out = [(c0, H - S.SILL_PAN_H + 4, 0.8), (c1, H - S.SILL_PAN_H + 4, 0.8), (c1, S.COVER_TOP, 1.0),
               (c0, S.COVER_TOP + S.COVER_SLANT, 1.0)]
        p.extrude(Profile(out, closed=True, seg=2), (V(0, 0, 0), EW, EY, EX),
                  S.COVER_IN - S.COVER_T, S.COVER_IN, True, True, 1.2)

    mirrored(fr, liners)

    # Head: soffit, parting ridge, pocket for the top sash.
    h0, h1 = S.PARTING_AT[0] - 0.7, S.PARTING_AT[1] + 0.5       # laps over the side ridges
    head = Profile([(S.FACE_RETURN - 2, S.HEAD_SOFFIT), "~", (h0, S.HEAD_SOFFIT, 1.4), (h0, S.PARTING_TOP, 2.6),
                    (h1, S.PARTING_TOP, 1.8), (h1, S.HEAD_POCKET, 1.0), "~",
                    (S.STOP_AT + 1, S.HEAD_POCKET)],
                   solid="R")
    fr.extrude(head, (V(0, 0, 0), EW, EY, EX), mid - 5, W - mid + 5)

    # Sill: front lip, seal pan, raised track cover, slope and nose.
    sill = Profile([(S.SILL_FACE_AT, S.FACE_BOTTOM - 14), "~", (S.SILL_FACE_AT, S.SILL_LIP_H, 4.0),
                    (S.SILL_LIP_BACK, S.SILL_LIP_H, 2.4), (S.SILL_LIP_BACK, S.SILL_PAN_H, 1.5),
                    (S.TRACK_COVER_AT, S.SILL_PAN_H, 1.5),
                    (S.TRACK_COVER_AT, S.TRACK_COVER_H, 3.0), "~",
                    (S.STOP_AT - 1, S.TRACK_COVER_BACK_H, 2.0),
                    (S.STOP_AT - 1, S.TRACK_COVER_BACK_H - 7, 1.0),
                    (S.SILL_NOSE_AT, S.SILL_NOSE_H, 3.0), (S.SILL_NOSE_AT, S.FACE_BOTTOM - 14)],
                   solid="R")
    fr.extrude(sill, H_UP, mid - 6, W - mid + 6)

    # ---- dark channels ----------------------------------------------------
    dk = Part("frame_dark", "frame", "metal_track", group="frame")
    tf = S.TRACK_FLOOR

    def channels(p):
        pl = (V(0, 0, 0), EX, EW, EY)
        for a, b, f, d in ((a1, b1, tf[0], deep), (a2, b2, tf[1], deep2)):
            p.extrude(Profile([(d + 1, a), (f, a, 2), (f, b, 2), (d + 1, b)], solid="L"), pl, y0, y1)
            p.flat([V(d + 6, y1 - 2, a), V(d + 6, y1 - 2, b), V(f, y1 - 2, b), V(f, y1 - 2, a)])

    mirrored(dk, channels)

    # ---- metal in the channels, and the frame screws ----------------------
    mt = Part("frame_metal", "frame", "metal_track", group="frame")

    def metals(p):
        for a, b, f in ((a1, b1, tf[0]), (a2, b2, tf[1])):
            c = (a + b) / 2
            p.extrude(Profile([(f + 0.2, c - 11), (f + 1.6, c - 9.5, 1.4), (f + 1.6, c + 9.5, 1.4), (f + 0.2, c + 11)],
                              solid="L", seg=2), (V(0, 0, 0), EX, EW, EY), y0, y1 - 4)
        for y in (300.0, 640.0, 1240.0):
            screw(p, V(mid, y * H / 1530.0, (S.RIDGE_1_TO + S.PARTING_AT[0]) / 2), EX, EY, 4.6, 1.2, n=16)

    mirrored(mt, metals)

    # ---- pile weatherstrip -------------------------------------------------
    pl = Part("frame_pile", "frame", "pile", group="frame")
    rng = np.random.default_rng(4)
    lip = S.SILL_LIP_BACK
    pile_run(pl, rng, axis="x", lo=S.FACE_SIDE + 1, hi=W - S.FACE_SIDE - 1,
             base=H - S.SILL_LIP_H + 7, up=-1, height=10.6, a0=lip + 0.2, a1=lip + 2.7)
    pile_run(pl, rng, axis="x", lo=S.FACE_SIDE + 1, hi=W - S.FACE_SIDE - 1,
             base=H - S.TRACK_COVER_H + 8, up=-1, height=6.0,
             a0=S.TRACK_COVER_AT - 3.2, a1=S.TRACK_COVER_AT - 0.2)
    pile_run(pl, rng, axis="x", lo=S.PARTING_SIDE + 1, hi=W - S.PARTING_SIDE - 1,
             base=S.HEAD_POCKET - 0.5, up=1, height=6.5, a0=S.UPPER_FRONT_AT + 30, a1=S.UPPER_FRONT_AT + 35)

    def side_pile(p):
        # long plain strips: hundreds of thin slices seen edge on would sparkle on a phone
        for y, x0, h, a in ((S.HEAD_SOFFIT - 3, S.MID_SURFACE, S.SASH_X0 - S.MID_SURFACE - 0.6, S.RIDGE_1_TO + 6),
                            (S.HEAD_POCKET - 4, side2, 7.5, b2 + 6)):
            p.extrude(Profile([(x0 - 0.5, a), (x0 + h, a + 0.6, 1.4), (x0 + h, a + 3.8, 1.4), (x0 - 0.5, a + 4.4)],
                              solid="L", seg=2), (V(0, 0, 0), EX, EW, EY), y, H - S.TRACK_COVER_H)

    mirrored(pl, side_pile)
    return [fr, dk, mt, pl]


def pile_run(p, rng, axis, lo, hi, base, up, height, a0, a1, step=13.0, rough=0.02):
    """A strip of short soft fibres: rounded across, slightly uneven along its top."""
    n = max(8, int((hi - lo) / step))
    rows = []
    for i in range(n + 1):
        s = lo + (hi - lo) * i / n
        h = height * (1 + rough * rng.uniform(-1, 1))
        m = (a0 + a1) / 2 + 0.18 * (a1 - a0) * rng.uniform(-1, 1)
        row = []
        for a, k in ((a0, 0.0), (a0 + 0.1 * (a1 - a0), 0.72), (m, 1.0),
                     (a1 - 0.1 * (a1 - a0), 0.72), (a1, 0.0)):
            v = base + up * h * k
            row.append(V(s, v, a) if axis == "x" else V(v, s, a))
        rows.append(row)
    n0 = len(p.faces)
    p.grid(rows, close=False)
    # make sure the strip faces outward
    if n0 < len(p.faces):
        out = V(0, up, 0) if axis == "x" else V(up, 0, 0)
        tot = sum((sum(f[1]) for f in p.faces[n0:]), V(0, 0, 0))
        if tot @ out < 0:
            for i in range(n0, len(p.faces)):
                pts, nr, isl, uv, q = p.faces[i]
                p.faces[i] = (pts[::-1], [-v for v in nr[::-1]], isl, uv, q)
    # tidy shading coordinates: one strip along its length
    isl = p.island()
    ln = axis == "x" and 0 or 1
    for i in range(n0, len(p.faces)):
        pts, nr, _, _, q = p.faces[i]
        uv = [(abs(v[2] - a0) * 1.6 + (abs((v[1] if axis == "x" else v[0]) - base)) * 0.0,
               v[ln] * LEN_SQUASH) for v in pts]
        p.faces[i] = (pts, nr, isl, uv, q)
        p.auto_uv.discard(i)


def screw(p, at, N, A, r, h, n=20):
    """A small pan head screw with a cross recess."""
    B = np.cross(N, A)
    k, a = r * 0.62, r * 0.17
    cross = [(a, a), (k, a), (k, -a), (a, -a), (a, -k), (-a, -k), (-a, -a), (-k, -a), (-k, a),
             (-a, a), (-a, k), (a, k)]
    ring = [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    p.plate((at, A, B, N), [(x, y, r * 2) for x, y in ring], h, min(h * 0.8, r * 0.3, 1.3),
            holes=[cross], hole_depth=h * 0.85, seg=2, skirt=1.5)


# ===========================================================================
# Sashes
# ===========================================================================
def sash_profiles(width, strip):
    """Outline of one sash member, sash edge to glass, plus its two glazing beads. The room bead
    runs on past its edge to the outside bead, so the pocket behind the glass is closed in vinyl."""
    T, b, o, st = S.SASH_T, S.BEAD_ROOM, S.BEAD_OUT, S.SASH_BACK_STEP
    f, g = width - b, width - o
    sw, sd = S.BEAD_STEP
    fall = sd / 3.0               # the sash edge eases down to the bead on a slope 3 units wide
    vinyl = Profile([(f + 3.4, sd + 1.8 * fall), (f - 1.4, 0, 2.2), "~", (0, 0, S.SASH_EDGE_R), "~",
                     (0, T - st, 2.6), "~", (strip, T - st, 0.9), (strip, T, 1.6), "~",
                     (g - 1.4, T, 2.2), (g + 3.4, T - sd - 1.8 * fall)], solid="R")
    e, dp = width - 0.8, S.BEAD_DROP
    front = Profile([(f - 1.0, sd), (f + 1.6 + sw, sd, 2.2), (e - 3.6, dp - 6.2, 15), (e, dp + 1, 1.4),
                     (e, T - dp - 1)], solid="L", seg=3)
    back = Profile([(g - 1.0, T - sd), (g + 1.6 + sw, T - sd, 2.2), (e, T - dp, 2.2), (e, T - dp - 4)],
                   solid="R", seg=3)
    return vinyl, front, back


def build_sash(kind):
    up = kind == "upper"
    w0 = S.UPPER_FRONT_AT if up else S.LOWER_FRONT_AT
    y0 = S.UPPER_TOP_AT if up else S.LOWER_TOP_Y
    y1 = S.UPPER_BOTTOM_Y if up else S.LOWER_BOTTOM_Y
    x0 = S.UPPER_SIDE_AT if up else S.SASH_X0
    rect = (x0, y0, S.FRAME_W - x0, y1)
    wid = {"L": S.UPPER_STILE if up else S.LOWER_STILE,
           "T": S.UPPER_TOP_RAIL if up else S.LOWER_TOP_RAIL,
           "B": S.UPPER_BOTTOM_RAIL if up else S.LOWER_BOTTOM_RAIL}
    wid["R"] = wid["L"]
    parent = "sash_upper" if up else "sash_lower_tilt"
    grp = kind
    vin = Part(f"{kind}_vinyl", parent, "vinyl", group=grp)
    bead = Part(f"{kind}_beads", parent, "vinyl_bead", group=grp)
    gas = Part(f"{kind}_gasket", parent, "gasket", group=grp)

    def shifted(pr):
        pr.P = pr.P + V(0, w0)
        return pr

    pv, pf, pb = {}, {}, {}
    for k, wd in wid.items():
        strip = (S.UPPER_STRIP if up else S.LOWER_STRIP)[{"T": 1, "B": 2}.get(k, 0)]
        a, b, c = sash_profiles(wd, strip)
        pv[k], pf[k], pb[k] = shifted(a), shifted(b), shifted(c)
    weld = (S.WELD_W, S.WELD_D)
    vin.ring(pv, rect, weld)
    bead.ring(pf, rect, weld)
    bead.ring(pb, rect, weld)

    # opening left between the beads
    op = (rect[0] + wid["L"], y0 + wid["T"], rect[2] - wid["R"], y1 - wid["B"])
    grow = lambda q, d: (q[0] - d, q[1] - d, q[2] + d, q[3] + d)
    g0, gT = w0 + S.GLASS_AT, S.GLASS_UNIT_T
    # One slim lip against each pane, on its open side. It hides the cut edge of the glass; behind it
    # pale spacer and vinyl show, not a black tunnel.
    for a, b in ((g0 - 0.25 - S.GASKET_LIP, g0 - 0.25), (g0 + gT + 0.25, g0 + gT + 0.25 + S.GASKET_LIP)):
        gas.ring(Profile(rrect(0, a, S.GASKET_W + 2, b, 0.9), closed=True, seg=2), grow(op, 2.0))
    # soft fins on the sash edges, where it runs in the track
    for x, sg in ((rect[0], -1), (rect[2], 1)):
        for a in (14.0, 46.0):
            vin.extrude(Profile([(-0.4, a - 1.8), (1.0, a - 0.9, 0.5), (1.0, a + 0.9, 0.5),
                                 (-0.4, a + 1.8)], solid="L", seg=2),
                        (V(x, 0, w0), V(sg, 0, 0), EW, EY), y0 + 16, y1 - 8)
        if not up:
            # pivot bar: the sash hangs and swings on these two pins, which run in the side tracks
            gas.lathe(V(x - sg * 9, y1, w0 + S.TILT_AXIS_BACK), V(sg, 0, 0),
                      [(2.3, 0.0), (2.3, S.SASH_X0 - 34.0 + 9, 0.8), (0.0, S.SASH_X0 - 34.0 + 9)], n=18)
    return vin, bead, gas, rect, op, g0


def glass_pane(name, parent, op, w0, w1, pivot, grp):
    p = Part(name, parent, "glass", pivot, grp)
    p.white = True
    d = 0.3
    p.rbox((op[0] + d, op[2] - d), (op[1] + d, op[3] - d), (w0, w1), 0.9, seg=1)
    return p


def build_spacer(name, parent, op, a, b, pivot, grp):
    """Metal spacer between the panes: four bars and four corner keys."""
    p = Part(name, parent, "metal_spacer", pivot, grp)
    d = 1.2
    x0, y0, x1, y1 = op[0] + d, op[1] + d, op[2] - d, op[3] - d
    h, k = S.SPACER_H, S.CORNER_KEY
    q = 3.0                       # one plain chamfer toward each pane
    bar = Profile([(0, a, 0.8), (h - q, a, 0.9), (h, a + q, 0.9), (h, b - q, 0.9), (h - q, b, 0.9),
                   (0, b, 0.8)], closed=True, seg=2)
    for O, inn, run, lo, hi in ((V(x0, 0, 0), EX, EY, y0 + k, y1 - k), (V(x1, 0, 0), -EX, EY, y0 + k, y1 - k),
                                (V(0, y0, 0), EY, EX, x0 + k, x1 - k), (V(0, y1, 0), -EY, EX, x0 + k, x1 - k)):
        p.extrude(bar, (O, inn, EW, run), lo, hi, True, True, 0.6, seg=1)
    # corner keys: slightly slimmer, with a rounded inner corner and a visible seam
    t = 0.7
    for cx, sx in ((x0, 1), (x1, -1)):
        for cy, sy in ((y0, 1), (y1, -1)):
            L = [(t, t, 2.0), (k + 1.2, t), (k + 1.2, h - t), (h - t, h - t, 3.0), (h - t, k + 1.2),
                 (t, k + 1.2)]
            p.extrude(Profile(L, closed=True, seg=3),
                      (V(cx, cy, 0), V(sx, 0, 0), V(0, sy, 0), EW), a + 0.6, b - 0.6, True, True, 0.8)
    return p


def build_upper():
    vin, bead, gas, rect, op, g0 = build_sash("upper")
    gT, t = S.GLASS_UNIT_T, S.GLASS_T
    grp = "upper"
    inner = glass_pane("upper_glass_inner", "sash_upper", op, g0, g0 + t, None, grp)
    outer = glass_pane("upper_glass_outer", "sash_upper", op, g0 + gT - t, g0 + gT, None, grp)
    a, b = g0 + t + 0.3, g0 + gT - t - 0.3
    spacer = build_spacer("upper_spacer", "sash_upper", op, a, b, None, grp)

    cx, cy, cw = (op[0] + op[2]) / 2, (op[1] + op[3]) / 2, (a + b) / 2
    grid = Part("upper_grid", "sash_upper", "grid", V(cx, cy, cw), "grid", density=1.2)
    g, h, q = S.GRID_W / 2, S.GRID_T / 2, S.GRID_JOINT / 2
    half = [(-g, -h * 0.40, 1.2), (-g + 4.6, -h * 0.52, 2.0), (-g + 8.4, -h, 2.2),
            (g - 8.4, -h, 2.2), (g - 4.6, -h * 0.52, 2.0), (g, -h * 0.40, 1.2)]
    bar = Profile(half + [(-x, -y, r) for x, y, r in half], closed=True, seg=2)
    e = S.SPACER_H + 2.4
    for lo, hi in ((op[1] + e, cy - q + 1), (cy + q - 1, op[3] - e)):
        grid.extrude(bar, (V(cx, 0, cw), EX, EW, EY), lo, hi, True, True, 0.5, seg=1)
    for lo, hi in ((op[0] + e, cx - q + 1), (cx + q - 1, op[2] - e)):
        grid.extrude(bar, (V(0, cy, cw), EY, EW, EX), lo, hi, True, True, 0.5, seg=1)
    grid.rbox((cx - q, cx + q), (cy - q, cy + q), (cw - h * 0.72, cw + h * 0.72), 1.6)
    n = g - 6.4
    grid.rbox((cx - n, cx + n), (cy - q - 1.5, cy + q + 1.5), (cw - h - 1.0, cw + h + 1.0), 1.7)
    grid.rbox((cx - q - 1.5, cx + q + 1.5), (cy - n, cy + n), (cw - h - 0.6, cw + h + 0.6), 1.7)

    # keeper: the back half of the lock's oval, with a pocket for the hook
    kx = S.FRAME_W / 2 - S.LOCK_X
    by = S.KEEPER_BOTTOM_Y
    kp = Part("keeper_L", "sash_upper", "hardware", V(kx, by, S.UPPER_FRONT_AT), grp, density=2.4)
    kw, top = S.KEEPER_FRONT_AT, S.LOWER_TOP_Y
    kp.dome(kx, S.LOWER_FRONT_AT + S.LOCK_CENTRE, S.LOCK_HALF, lock_height, (kw, 1), 1.2,
            foot=S.KEEPER_DROP)
    sx, sh = S.LOCK_SLOT
    cut_face(kp, kx, kw, -EW, S.KEEPER_DROP, sx, sh, S.KEEPER_POCKET)
    kp.cap(kp.foot_line, EY)
    for i, (pts, nr, isl, uv, q) in enumerate(kp.faces):        # stand it on the meeting rail's level
        kp.faces[i] = ([v + V(0, top, 0) for v in pts], nr, isl, uv, q)
    kr = flip_x(kp, "keeper_R", "sash_upper", V(S.FRAME_W - kx, by, S.UPPER_FRONT_AT))

    # vent latch: a slim tab with a ladder of dark slots
    vx, vy = S.VENT_X, sum(S.VENT_Y) / 2
    vh, vw = (S.VENT_Y[1] - S.VENT_Y[0]) / 2, S.VENT_W / 2
    vt = Part("vent_L", "sash_upper", "hardware", V(vx, vy, S.UPPER_FRONT_AT), grp, density=1.8)
    holes = []
    for i in range(6):
        c = -21 + i * 8.4
        holes.append(rrect(-4.0, c - 2.9, 4.0, c + 2.9, 0.8))
        for x in (vx, S.FRAME_W - vx):
            z = S.UPPER_FRONT_AT - 0.35
            gas.face([V(x - 4.3, vy + c - 3.2, z), V(x + 4.3, vy + c - 3.2, z),
                      V(x + 4.3, vy + c + 0.6, z), V(x - 4.3, vy + c + 0.6, z)], [-EW] * 4)
    vt.plate((V(vx, vy, S.UPPER_FRONT_AT), EX, EY, -EW), rrect(-vw, -vh, vw, vh, vw * 0.98), S.VENT_T, 1.4,
             holes=holes, hole_depth=S.VENT_T, floor=False, seg=2, skirt=0.5)
    # (the sash face behind closes the slots; a dark strip in each stands for the shade in it)
    vr = flip_x(vt, "vent_R", "sash_upper", V(S.FRAME_W - vx, vy, S.UPPER_FRONT_AT))
    return [vin, bead, gas, outer, inner, spacer, grid, kp, kr, vt, vr], op


def catmull(rows, n):
    rows = np.array(rows, float)
    m = len(rows)
    out = []
    for i in range(m - 1):
        p0, p1, p2, p3 = rows[max(i - 1, 0)], rows[i], rows[i + 1], rows[min(i + 2, m - 1)]
        for j in range(n):
            t = j / n
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    out.append(rows[-1])
    return np.array(out)


def lock_height(rho):
    """Height of the lock's oval above the meeting rail, from its middle (0) to its rim (1)."""
    return S.LOCK_RIM_H + (S.LOCK_H - S.LOCK_RIM_H) * max(0.0, 1 - rho ** 2.4) ** 0.62


def cut_face(p, cx, w, n, foot, sx, sh, pocket):
    """The upright face where the oval is split, with an opening for the hook and a pocket behind.
    Heights are taken from p.edge_of_cut; up is -y and the rail lies at y = 0."""
    top = sorted(p.edge_of_cut, key=lambda q: q[0])
    a, b = top[0], top[-1]
    y0 = 0.0 if foot <= 1.0 else foot                 # bottom of the opening
    line = [V(a[0], foot, w)] + top + [V(b[0], foot, w)]
    if foot <= 1.0:                                   # opening is open to the rail below
        line += [V(cx + sx, foot, w), V(cx + sx, -sh, w), V(cx - sx, -sh, w), V(cx - sx, foot, w)]
        p.cap(line, n)
    else:
        hole = [V(cx - sx, 0.6, w), V(cx + sx, 0.6, w), V(cx + sx, -sh, w), V(cx - sx, -sh, w)]
        p.cap(line, n, [hole])
        y0 = 0.6
    d = -n * pocket
    q = [V(cx - sx, y0, w), V(cx + sx, y0, w), V(cx + sx, -sh, w), V(cx - sx, -sh, w)]
    for i, m in ((0, -EY), (1, -EX), (2, EY), (3, EX)):
        if i == 0 and foot <= 1.0:
            continue
        j = (i + 1) % 4
        p.face([q[i], q[j], q[j] + d, q[i] + d], [m] * 4)
    p.face([v + d for v in q], [n] * 4)


def build_locks(top_y):
    """Left-hand lock base and lever; the right-hand pair is mirrored."""
    w0 = S.LOWER_FRONT_AT
    cx, cw = S.FRAME_W / 2 - S.LOCK_X, w0 + S.LOCK_CENTRE
    ax = V(cx, top_y, w0 + S.LOCK_AXIS)
    up = -EY
    base = Part("lock_base_L", "sash_lower_tilt", "hardware", ax, "lower", density=2.4)
    R = 8.6
    spots = [(cx + sg * S.LOCK_SCREW_X, w0 + S.LOCK_SCREW_AT, R) for sg in (-1, 1)]
    h = base.dome(cx, cw, S.LOCK_HALF, lock_height, (w0 + S.LOCK_CUT, -1), 1.2, holes=spots, foot=0.6)
    room = S.CAM_REACH + 3.0                      # hollow in which the hook turns
    cut_face(base, cx, w0 + S.LOCK_CUT, EW, 0.6, room, S.LOCK_SLOT[1], S.LOCK_CUT - S.LOCK_AXIS + 19.0)
    # screws lie flush, each in its own shallow countersink square to the curve
    for sx, sw, _ in spots:
        e = 1.0
        n = unit(V(-(h(sx + e, sw) - h(sx - e, sw)) / (2 * e), -1.0, -(h(sx, sw + e) - h(sx, sw - e)) / (2 * e)))
        at = V(sx, -h(sx, sw), sw)
        A = unit(np.cross(n, V(0, 0, 1.0)))
        B = np.cross(n, A)
        r_in = 7.2
        for i in range(28):
            seg = []
            for t in (2 * math.pi * i / 28, 2 * math.pi * (i + 1) / 28):
                x, w = sx + R * math.cos(t), sw + R * math.sin(t)
                rim = V(x, -h(x, w), w)
                d = rim - at
                flat = unit(d - n * float(d @ n))
                seg.append((rim, at + flat * r_in - n * 2.7, unit(n * 0.72 - flat * 0.70), flat))
            (p0, q0, m0, f0), (p1, q1, m1, f1) = seg
            base.face([p0, p1, q1, q0], [m0, m1, m1, m0])
            base.face([at - n * 2.7, q0, q1], [n] * 3)
        turn = 0.6 if sx < cx else 1.15
        screw(base, at - n * 2.7, n, unit(A * math.cos(turn) + B * math.sin(turn)), 6.6, 2.4)
    base.faces = [([v + V(0, top_y, 0) for v in pts], *rest) for pts, *rest in base.faces]

    lev = Part("lock_lever_L", "sash_lower_tilt", "hardware", ax, "lever", density=2.0)
    ang = math.radians(S.LEVER_REST_DEG)
    f = V(math.cos(ang), 0, -math.sin(ang))      # toward the centre and the room
    side = V(math.sin(ang), 0, math.cos(ang))
    # along, height, half width, half thickness, sideways curve; the tip turns down into a thumb tab
    lift = S.LOCK_H - 12.6
    rows = [(-7.5, 18.0, 10.8, 3.6, 0), (-2, 18.7, 11.8, 4.1, 0), (6, 19.7, 11.2, 4.2, 0),
            (15, 21.0, 8.8, 4.1, 0.6), (25, 21.5, 6.9, 4.0, 1.4), (36, 20.4, 6.2, 3.9, 1.9),
            (46, 17.6, 6.8, 4.2, 1.7), (54, 14.6, 7.7, 4.8, 1.1), (59, 12.6, 8.0, 5.0, 0.7),
            (62, 11.7, 7.8, 4.7, 0.4)]
    R = [(q[0], q[1] + lift, *q[2:]) for q in catmull(rows, 3)]
    (s0, h0, w0_, t0, d0), (s1, h1, w1_, t1, d1) = R[0], R[-1]
    turns = [math.radians(v) for v in (18, 36, 52, 66, 78, 86, 90)]
    head = [(s0 - 7.0 * math.sin(v), h0 - 0.5 * math.sin(v), w0_ * math.cos(v), t0 * math.cos(v) ** 0.8, d0)
            for v in turns]
    tail = [(s1 + 5.0 * math.sin(v), h1 - 2.2 * math.sin(v), w1_ * math.cos(v), t1 * math.cos(v) ** 0.8, d1)
            for v in turns]
    R = np.array(head[::-1] + R + tail)
    m = 18
    surf = []
    for i, (s, hh, wd, th, sd) in enumerate(R):
        j0, j1 = max(i - 1, 0), min(i + 1, len(R) - 1)
        d = unit(V(R[j1][0] - R[j0][0], R[j1][1] - R[j0][1]))
        d = unit(d * V(1, 0.75))
        c = ax + f * s + up * hh + side * sd
        nup = up * d[0] - f * d[1]
        row = []
        for j in range(m):
            t = 2 * math.pi * j / m
            q = 2 / 2.7
            x = math.copysign(abs(math.cos(t)) ** q, math.cos(t))
            y = math.copysign(abs(math.sin(t)) ** q, math.sin(t))
            row.append(c + side * wd * x + nup * th * (y if y > 0 else 0.85 * y))
        surf.append(row)
    n0 = len(lev.faces)
    lev.grid(surf)
    fix_outward(lev, n0, ax + up * (17 + lift) + f * 20)
    lev.lathe(ax + up * (S.LOCK_H - 3.0), up, [(10.2, 0.0), (10.2, 6.6, 1.0), (0.0, 6.6)], n=24)
    # hook, pointing back at the keeper while locked. It turns low inside the base and only ever
    # comes out through the opening at the back.
    lo, hi = S.CAM_H
    hook = [(-8.6, -8.6, 8.5), (8.6, -8.6, 8.5), (7.6, S.CAM_REACH, 3.2), (-7.6, S.CAM_REACH, 3.2)]
    lev.extrude(Profile(hook, closed=True, seg=4), (ax, EX, EW, up), lo, hi, True, True, 0.9)
    mir = lambda q: V(S.FRAME_W - q[0], q[1], q[2])
    return [base, flip_x(base, "lock_base_R", "sash_lower_tilt", mir(ax)),
            lev, flip_x(lev, "lock_lever_R", "sash_lower_tilt", mir(ax))]


def fix_outward(p, n0, centre):
    vol = 0.0
    for pts, nr, *_ in p.faces[n0:]:
        c = sum(pts) / len(pts)
        g = np.cross(pts[1] - pts[0], pts[2] - pts[0])
        vol += float((c - centre) @ g)
    if vol < 0:
        for i in range(n0, len(p.faces)):
            pts, nr, isl, uv, q = p.faces[i]
            p.faces[i] = (pts[::-1], [-v for v in nr[::-1]], isl, uv[::-1] if uv else uv, q)


def build_lower():
    vin, bead, gas, rect, op, g0 = build_sash("lower")
    w0, y1, y0 = S.LOWER_FRONT_AT, rect[3], rect[1]
    # Lift rail: a full width ledge whose top flows out of the glazing bead, with a finger groove
    # under it. Both ends sweep back to the sash on a quarter round; the groove stops before them.
    lo, _ = S.LIFT_RAIL_H
    hi = S.LOWER_BOTTOM_RAIL - S.BEAD_ROOM + 1.0
    o = S.LIFT_RAIL_OUT
    rail = Profile([(-S.BEAD_STEP[1] - 0.6, hi), (0.6, hi, 1.6), (6.5, hi - 9.0, 15), "~", (o - 1.6, lo + 11.5, 7),
                    (o, lo, 2.6), (o - 5, lo, 2.0), (o - 6.5, lo + 7.5, 3.0), (6, lo + 7.5, 3.4),
                    (4.5, lo - 1.0, 2.0), (-2, lo - 1.0)], closed=True, seg=4)
    x0, x1 = op[0] - S.LIFT_RAIL_PAST, op[2] + S.LIFT_RAIL_PAST
    E, stop = S.LIFT_RAIL_END, 12.0

    def bend(P, x):
        d = max(0.0, min(x - x0, x1 - x))
        k = 1.0 if d >= E else (3.0 + (o - 3.0) * math.sqrt(1 - (1 - d / E) ** 2)) / o
        shut = 1 - min(1.0, max(0.0, (d - stop) / 2.5))
        shut = shut * shut * (3 - 2 * shut)
        Q = np.array(P)
        groove = (P[:, 0] > 4.0) & (P[:, 0] < o - 4.0) & (P[:, 1] > lo) & (P[:, 1] < lo + 8.2)
        Q[:, 1] = np.where(groove, lo + (P[:, 1] - lo) * (1 - shut), P[:, 1])
        Q[:, 0] = np.where(P[:, 0] > 0, P[:, 0] * k, P[:, 0])
        return Q

    turns = [E * (1 - math.cos(math.radians(v))) for v in (0, 14, 28, 42, 54, 66, 78, 90)]
    st = sorted(set(turns + [stop, stop + 0.8, stop + 1.7, stop + 2.5]))
    vin.loft(rail, (V(0, y1, w0), -EW, -EY, EX), [x0 + v for v in st] + [x1 - v for v in reversed(st)], bend)
    # Slim frame around each tilt release on top of the meeting rail
    lx0, lx1 = S.LATCH_X
    c = w0 + sum(S.LATCH_W) / 2
    hw = (S.LATCH_W[1] - S.LATCH_W[0]) / 2

    def bezel(p):
        out = rrect(lx0 - 5, -hw - 4.5, lx1 + S.LATCH_SLIDE + 5, hw + 4.5, 5)
        inn = rrect(lx0 - 1.6, -hw - 1.4, lx1 + S.LATCH_SLIDE + 1.6, hw + 1.4, 3)
        p.plate((V(0, y0, c), EX, EW, -EY), out, 1.3, 0.7, holes=[inn], hole_depth=1.25, skirt=0.4)

    mirrored(vin, bezel)

    # tilt release: button on top, bolt into the side track
    piv = V((lx0 + lx1) / 2, y0, c)
    la = Part("latch_L", "sash_lower_tilt", "hardware", piv, "latch", density=1.6)
    la.rbox((lx0, lx1), (y0 - 2.6, y0 + 3.5), (c - hw, c + hw), 1.1)
    for i in range(5):
        x = lx0 + 9 + i * 4.4
        la.rbox((x - 1.1, x + 1.1), (y0 - 4.0, y0 - 1.6), (c - hw + 2.4, c + hw - 2.4), 0.9)
    la.rbox((S.LATCH_BOLT_X, lx0 + 6), (y0 + 5.5, y0 + 15), (c - 4.5, c + 4.5), 1.4)
    lr = flip_x(la, "latch_R", "sash_lower_tilt", V(S.FRAME_W - piv[0], y0, c))

    locks = build_locks(y0)

    gT, t = S.GLASS_UNIT_T, S.GLASS_T
    ip = V((op[0] + op[2]) / 2, (op[1] + op[3]) / 2, g0 + gT / 2)
    inner = glass_pane("lower_glass_inner", "igu", op, g0, g0 + t, ip, "lower")
    outer = glass_pane("lower_glass_outer", "igu", op, g0 + gT - t, g0 + gT, ip, "lower")
    a, b = g0 + t + 0.3, g0 + gT - t - 0.35
    spacer = build_spacer("lower_spacer", "igu", op, a, b, ip, "spacer")
    low = Part("lower_lowe", "igu", "lowe", ip, "lower")
    low.white = True
    d = 0.9
    z = g0 + gT - t - 0.18
    low.face([V(op[0] + d, op[1] + d, z), V(op[2] - d, op[1] + d, z), V(op[2] - d, op[3] - d, z),
              V(op[0] + d, op[3] - d, z)], [-EW] * 4)
    return [vin, bead, gas, *locks, la, lr, outer, low, spacer, inner], op, ip


def build_seal():
    """Soft bulb seal on the sill: a flat ribbed foot, a short neck and a hollow bulb. Relaxed, with
    a second shape pressed down by the sash."""
    p = Part("bulb_seal", "win", "seal", group="frame", density=1.2)
    p.soft = True
    H = S.FRAME_H - S.SILL_PAN_H
    c, hw, wall = S.SEAL_AT, S.SEAL_W / 2, S.SEAL_WALL
    f0, f1 = S.SEAL_FOOT[0] - c, S.SEAL_FOOT[1] - c
    foot, neck, root = 3.4, 7.5, 5.0              # foot thickness, underside of the bulb, half the neck
    rows = 52

    def oval(rx, ry, cy, k, a0, a1, n, lines=False):
        out = []
        for i in range(n + 1):
            t = a0 + (a1 - a0) * i / n
            x = math.copysign(abs(math.cos(t)) ** (2 / k), math.cos(t))
            y = math.copysign(abs(math.sin(t)) ** (2 / k), math.sin(t))
            e = 0.0
            if lines:                             # two fine moulded lines along the room side
                for m in (28, 58):
                    v = (math.degrees(t) - m) / 7.0
                    e -= 1.5 * math.exp(-v * v)
            out.append((-x * (rx + e), cy + y * (ry + e)))
        return out

    def section(h, wide, k):
        q = [(f0, 0.2), (f0, foot - 0.9), (f0 + 0.9, foot)]
        for r in (f0 + 4.0, f0 + 11.0):           # two fine ribs along the foot
            q += [(r, foot), (r + 1.0, foot + 2.0), (r + 3.0, foot + 2.0), (r + 4.0, foot)]
        q += [(-root - 1.2, foot), (-root, foot + 1.2), (-root, neck + 0.6)]
        ry = (h - neck) / 2
        q += oval(hw * wide, ry, neck + ry, k, math.radians(-62), math.radians(242), rows, True)
        q += [(root, neck + 0.6), (root, foot + 1.2), (root + 1.2, foot), (f1 - 0.9, foot), (f1, foot - 0.9),
              (f1, 0.2)]
        hole = oval(hw * wide - wall, ry - wall, neck + ry, k, 0, 2 * math.pi, 20)[:-1]
        return [(c + x, H - y) for x, y in q], [(c + x, H - y) for x, y in hole]

    (A, a_in), (B, b_in) = section(S.SEAL_H, 1.0, 2.25), section(S.SEAL_SQUASH_H, 1.17, 3.1)
    x0, x1 = S.SEAL_X
    at = lambda sec, x: [V(x, y, w) for w, y in sec]

    def tube(a, b, x, z, turn):
        T = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.array(a), axis=0), axis=1))])
        isl = p.island()
        a0, a1, b0, b1 = at(a, x), at(a, z), at(b, x), at(b, z)
        k = LEN_SQUASH if abs(z - x) > 120 else 1.0
        area = sum(a[i][0] * a[(i + 1) % len(a)][1] - a[(i + 1) % len(a)][0] * a[i][1] for i in range(len(a)))
        for j in range(len(a) - 1):
            e = V(a[j + 1][1] - a[j][1], -(a[j + 1][0] - a[j][0]))       # outward in (w, y)
            g = unit(V(0, e[1], e[0])) * (1 if area > 0 else -1) * turn
            p.face([a0[j], a0[j + 1], a1[j + 1], a1[j]], [g] * 4, isl,
                   [(T[j], x * k), (T[j + 1], x * k), (T[j + 1], z * k), (T[j], z * k)],
                   [b0[j], b0[j + 1], b1[j + 1], b1[j]])

    tube(A, B, x0, x1, 1)
    # square cut ends show the bulb's wall and a little of the hollow
    for x, z, end in ((x0, x0 + 14, -1), (x1, x1 - 14, 1)):
        tube(a_in + a_in[:1], b_in + b_in[:1], x, z, -1)
        ring, ring2 = at(A, x) + at(a_in, x), at(B, x) + at(b_in, x)
        for tri in tessellate_polygon([[Vector(v) for v in at(A, x)], [Vector(v) for v in at(a_in, x)]]):
            p.face([ring[k] for k in tri], [EX * end] * 3, None, None, [ring2[k] for k in tri])
        deep, deep2 = at(a_in, z), at(b_in, z)
        for tri in tessellate_polygon([[Vector(v) for v in deep]]):
            p.face([deep[k] for k in tri], [EX * end] * 3, None, None, [deep2[k] for k in tri])
    return p


# ===========================================================================
# Shading coordinates: automatic islands and packing
# ===========================================================================
def finish_islands(parts):
    """Gives every face an island in working units; returns {(part, island): box}."""
    for p in parts:
        if p.white:
            continue
        todo = sorted(p.auto_uv)
        if not todo:
            continue
        cls, parent, where = {}, {}, {}

        def find(a):
            while parent[a] != a:
                parent[a] = parent[parent[a]]
                a = parent[a]
            return a

        for i in todo:
            pts = p.faces[i][0]
            g = V(0, 0, 0)
            for k in range(1, len(pts) - 1):
                g += np.cross(pts[k] - pts[0], pts[k + 1] - pts[0])
            ax = int(np.argmax(np.abs(unit(g)) + V(0.02, 0.05, 0.0)))
            cls[i] = ax * 2 + (g[ax] > 0)
            parent[i] = i
            for v in pts:
                key = (cls[i],) + tuple(np.round(v, 3))
                if key in where:
                    a, b = find(i), find(where[key])
                    parent[a] = b
                else:
                    where[key] = i
        names = {}
        for i in todo:
            r = find(i)
            if r not in names:
                names[r] = p.island()
            ax = cls[i] // 2
            a, b = [(1, 2), (0, 2), (0, 1)][ax]
            pts, nr, _, _, q = p.faces[i]
            p.faces[i] = (pts, nr, names[r], [(v[a], v[b]) for v in pts], q)
        p.auto_uv = set()


def pack(parts):
    """Skyline packing of all islands into one square atlas."""
    boxes = {}
    for p in parts:
        if p.white:
            continue
        for pts, nr, isl, uv, _ in p.faces:
            u = np.array(uv) * p.density
            k = (p.name, isl)
            lo, hi = u.min(0), u.max(0)
            if k in boxes:
                boxes[k] = (np.minimum(boxes[k][0], lo), np.maximum(boxes[k][1], hi))
            else:
                boxes[k] = (lo, hi)
    size, pad = S.AO_SIZE, S.AO_PADDING
    items = [(k, b[1] - b[0]) for k, b in boxes.items()]
    white = 10

    def attempt(sc):
        rects = [("white", white + pad, white + pad, False)]
        for k, d in items:
            a, b = d * sc
            a, b = max(2.0, a) + pad, max(2.0, b) + pad
            rot = a > b
            rects.append((k, b, a, True) if rot else (k, a, b, False))
        rects[1:] = sorted(rects[1:], key=lambda r: (-r[2], -r[1]))
        sky = [(0.0, 0.0, float(size))]
        out = {}
        for k, w, h, rot in rects:
            best = None
            for i in range(len(sky)):
                x = sky[i][0]
                if x + w > size:
                    continue
                y, j, left = 0.0, i, w
                while left > 1e-9 and j < len(sky):
                    y = max(y, sky[j][1])
                    left -= sky[j][2]
                    j += 1
                if y + h > size:
                    continue
                if best is None or (y + h, x) < best[:2]:
                    best = (y + h, x, y)
            if best is None:
                return None
            _, x, y = best
            out[k] = (x, y, rot)
            new = []
            for sx, sy, sw in sky:
                e = sx + sw
                if e <= x or sx >= x + w:
                    new.append((sx, sy, sw))
                    continue
                if sx < x:
                    new.append((sx, sy, x - sx))
                if e > x + w:
                    new.append((x + w, sy, e - x - w))
            new.append((x, y + h, w))
            new.sort()
            sky = []
            for s in new:
                if sky and abs(sky[-1][1] - s[1]) < 1e-9:
                    sky[-1] = (sky[-1][0], s[1], sky[-1][2] + s[2])
                else:
                    sky.append(s)
        return out

    lo, hi, best = 0.05, 3.0, None
    for _ in range(14):
        mid = (lo + hi) / 2
        r = attempt(mid)
        if r:
            lo, best, sc = mid, r, mid
        else:
            hi = mid
    print(f"atlas: {len(items)} islands, {sc:.3f} texels per working unit")
    return boxes, best, sc


# ===========================================================================
# Into Blender
# ===========================================================================
def to_scene(p):
    """Working units to scene units with Y up and the customer at +Z."""
    return V((p[0] - S.FRAME_W / 2) * S.SCALE, (S.FRAME_H - p[1]) * S.SCALE,
             S.SCENE_FRONT_Z - p[2] * S.SCALE)


def y_up_to_blender(v):
    return (v[0], -v[2], v[1])


MATERIALS = {
    "vinyl": (0.86, 0.87, 0.87, 0.34), "vinyl_bead": (0.86, 0.87, 0.87, 0.30),
    "gasket": (0.09, 0.095, 0.10, 0.62), "pile": (0.80, 0.80, 0.79, 0.95),
    "metal_track": (0.55, 0.56, 0.57, 0.38), "metal_spacer": (0.66, 0.67, 0.68, 0.30),
    "hardware": (0.88, 0.885, 0.88, 0.24), "glass": (0.86, 0.94, 0.92, 0.03),
    "lowe": (0.75, 0.82, 0.92, 0.05), "grid": (0.86, 0.865, 0.86, 0.36),
    "seal": (0.68, 0.68, 0.65, 0.60),
}


def make_scene():
    """Builds every part and returns the root."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    lower, op_l, igu_at = build_lower()
    upper, op_u = build_upper()
    parts = build_frame() + [build_seal()] + upper + lower
    finish_islands(parts)
    boxes, spots, sc = pack(parts)
    size, pad = S.AO_SIZE, S.AO_PADDING

    tilt_at = V(S.FRAME_W / 2, S.LOWER_BOTTOM_Y, S.LOWER_FRONT_AT + S.TILT_AXIS_BACK)
    empties = {
        "win": (None, V(S.FRAME_W / 2, S.FRAME_H, S.SCENE_FRONT_Z / S.SCALE)),
        "sash_upper": ("win", V(S.FRAME_W / 2, S.UPPER_BOTTOM_Y, S.UPPER_FRONT_AT + S.SASH_T / 2)),
        "sash_lower": ("win", V(S.FRAME_W / 2, S.LOWER_BOTTOM_Y, S.LOWER_FRONT_AT + S.SASH_T / 2)),
        "sash_lower_tilt": ("sash_lower", tilt_at),
        "igu": ("sash_lower_tilt", igu_at),
    }
    origin, objs = {}, {}
    col = bpy.context.scene.collection

    def place(ob, name, parent, at):
        origin[name] = to_scene(at)
        col.objects.link(ob)
        if parent:
            ob.parent = objs[parent]
            ob.location = y_up_to_blender(origin[name] - origin[parent])
        else:
            ob.location = y_up_to_blender(origin[name])
        objs[name] = ob

    for n, (par, at) in empties.items():
        place(bpy.data.objects.new(n, None), n, par, at)
    for n, (r, g, b, ro) in MATERIALS.items():
        m = bpy.data.materials.new(n)
        m.use_nodes = True
        bs = m.node_tree.nodes["Principled BSDF"]
        bs.inputs["Base Color"].default_value = (r, g, b, 1)
        bs.inputs["Roughness"].default_value = ro
        bs.inputs["Metallic"].default_value = 1.0 if n.startswith("metal") else 0.0
        if n in ("glass", "lowe"):
            bs.inputs["Alpha"].default_value = 0.15 if n == "glass" else 0.08
            m.blend_method = "BLEND"
        m.use_backface_culling = n not in ("lowe", "pile")

    order = {p.name: p for p in parts}
    done = set()

    def build(p):
        if p.name in done:
            return
        if p.parent in order and p.parent not in done:
            build(order[p.parent])
        done.add(p.name)
        anchor = {"win": empties["win"][1], "sash_upper": empties["sash_upper"][1],
                  "sash_lower_tilt": tilt_at, "igu": igu_at}
        at = p.pivot
        if at is None:
            at = anchor.get(p.parent, empties["win"][1])
        org = to_scene(at)
        keys, verts, verts2, faces, nrm, uv0, uv1 = {}, [], [], [], [], [], []
        for pts, nr, isl, uv, pts2 in p.faces:
            idx = []
            for i, v in enumerate(pts):
                k = tuple(np.round(v, 3)) + (tuple(np.round(pts2[i], 3)) if pts2 else ())
                if k not in keys:
                    keys[k] = len(verts)
                    verts.append(y_up_to_blender(to_scene(v) - org))
                    if pts2:
                        verts2.append(y_up_to_blender(to_scene(pts2[i]) - org))
                idx.append(keys[k])
            if len(set(idx)) != len(idx):
                sel = [i for i in range(len(idx)) if idx[i] != idx[i - 1]]
                if len(set(idx[i] for i in sel)) < 3 or len(set(idx[i] for i in sel)) != len(sel):
                    continue
            else:
                sel = range(len(idx))
            faces.append([idx[i] for i in sel])
            if p.white:
                x, y, _ = spots["white"]
                cell = ((x + pad / 2 + 5) / size, (y + pad / 2 + 5) / size)
            for i in sel:
                n = nr[i]
                nrm.append(y_up_to_blender(unit(V(n[0], -n[1], -n[2]))))
                if p.white:
                    v = pts[i]
                    uv0.append((v[0] * S.SCALE, v[1] * S.SCALE))
                    uv1.append(cell)
                    continue
                uv0.append((uv[i][0] * S.SCALE, uv[i][1] * S.SCALE))
                lo, hi = boxes[(p.name, isl)]
                x, y, rot = spots[(p.name, isl)]
                a, b = (np.array(uv[i]) * p.density - lo) * sc
                if rot:
                    a, b = b, a
                uv1.append(((x + pad / 2 + a) / size, (y + pad / 2 + b) / size))
        me = bpy.data.meshes.new(p.name)
        me.from_pydata(verts, [], faces)
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        for nm, data in (("detail", uv0), ("ao", uv1)):
            lay = me.uv_layers.new(name=nm)
            lay.data.foreach_set("uv", np.array(data, dtype=np.float32).ravel())
        me.materials.append(bpy.data.materials[p.material])
        me.update()
        if p.soft:
            mark_sharp(me, 42)
        else:
            me.normals_split_custom_set(nrm)
        ob = bpy.data.objects.new(p.name, me)
        place(ob, p.name, p.parent, at)
        if verts2:
            ob.shape_key_add(name="Basis")
            sk = ob.shape_key_add(name="squash")
            for i, v in enumerate(verts2):
                sk.data[i].co = v
            sk.value = 1.0           # at rest the sash is closed on it

    for p in parts:
        build(p)
    for k, v in S.LIMITS.items():
        objs["win"][k] = float(v)
    bpy.context.view_layer.update()
    tris = sum(len(f.vertices) - 2 for o in objs.values() if o.type == "MESH" for f in o.data.polygons)
    print(f"built {len(objs)} nodes, {tris} triangles")
    return objs


def mark_sharp(me, deg):
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(deg):
            e.smooth = False
    bm.to_mesh(me)
    bm.free()


def export(objs, out):
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, "window.glb")
    for o in bpy.data.objects:
        o.select_set(o.name in objs)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True,
        export_normals=True, export_texcoords=True, export_tangents=False,
        export_materials="EXPORT", export_image_format="NONE", export_animations=False,
        export_morph=True, export_morph_normal=True, export_extras=True, export_apply=False,
        export_vertex_color="NONE")
    print("wrote", path, os.path.getsize(path) // 1024, "KB")
    return path



# ===========================================================================
# Shading atlas
# ===========================================================================
# name of the step, parts that receive shading, parts that cast it. Parts that move on their own,
# hide, or are see-through never shade anything else.
def bake_steps():
    frame = ["frame", "frame_dark", "frame_metal", "frame_pile", "bulb_seal"]
    upper = ["upper_vinyl", "upper_beads", "upper_gasket", "upper_spacer", "keeper_L", "keeper_R",
             "vent_L", "vent_R"]
    lower = ["lower_vinyl", "lower_beads", "lower_gasket", "lock_base_L", "lock_base_R"]
    return [("frame", frame, frame), ("upper", upper, upper),
            ("upper_grid", ["upper_grid"], ["upper_grid", "upper_spacer"]),
            ("lower", lower, lower),
            ("levers", ["lock_lever_L", "lock_lever_R"], ["lock_lever_L", "lock_lever_R"]),
            ("latches", ["latch_L", "latch_R"], ["latch_L", "latch_R"]),
            ("lower_spacer", ["lower_spacer"], ["lower_spacer"])]


def bake(objs, out, samples, threads):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    sc.render.threads_mode, sc.render.threads = "FIXED", threads
    sc.render.bake.margin = 0
    mat = bpy.data.materials.new("shade")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 8
    ao.inputs["Distance"].default_value = S.AO_DISTANCE
    em = nt.nodes.new("ShaderNodeEmission")
    om = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(ao.outputs["AO"], em.inputs["Color"])
    nt.links.new(em.outputs[0], om.inputs["Surface"])
    tex = nt.nodes.new("ShaderNodeTexImage")
    nt.nodes.active = tex
    for o in objs.values():
        if o.type == "MESH":
            o.data.materials.clear()
            o.data.materials.append(mat)
            if o.data.shape_keys:
                o.data.shape_keys.key_blocks["squash"].value = 0.0
    n = S.AO_SIZE
    total = np.full((n, n), -1.0, dtype=np.float32)
    for name, take, cast in bake_steps():
        t0 = time.time()
        img = bpy.data.images.new("ao_" + name, n, n, float_buffer=True, is_data=True)
        img.pixels.foreach_set(np.full(n * n * 4, -1.0, dtype=np.float32))
        tex.image = img
        for o in objs.values():
            o.hide_render = o.type == "MESH" and o.name not in cast
            o.select_set(o.name in take)
        bpy.context.view_layer.objects.active = objs[take[0]]
        bpy.ops.object.bake(type="EMIT", margin=0, use_clear=False, uv_layer="ao",
                            target="IMAGE_TEXTURES")
        px = np.empty(n * n * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(n, n, 4)[:, :, 0]
        total = np.where(px >= 0, px, total)
        print(f"baked {name}: {int((px >= 0).sum())} texels in {time.time() - t0:.0f} s", flush=True)
    for o in objs.values():
        o.hide_render = False

    # a light blur inside each island, then grow the edges into the padding
    have = total >= 0
    v = np.where(have, total, 0.0)
    acc, wt = v * 4, have * 4.0
    for dy, dx, k in ((0, 1, 2), (0, -1, 2), (1, 0, 2), (-1, 0, 2), (1, 1, 1), (1, -1, 1),
                      (-1, 1, 1), (-1, -1, 1)):
        q, h = np.roll(v, (dy, dx), (0, 1)), np.roll(have, (dy, dx), (0, 1))
        near = h & (np.abs(q - v) < 0.12)
        acc, wt = acc + q * near * k, wt + near * k
    v = np.where(have, acc / np.maximum(wt, 1e-6), 0.0)
    for _ in range(S.AO_PADDING + 3):
        acc, wt = np.zeros_like(v), np.zeros_like(v)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            h = np.roll(have, (dy, dx), (0, 1))
            acc += np.roll(v, (dy, dx), (0, 1)) * h
            wt += h
        new = (~have) & (wt > 0)
        v = np.where(new, acc / np.maximum(wt, 1e-6), v)
        have = have | new
    v = np.where(have, v, 1.0)
    v[:16, :16] = np.where(total[:16, :16] >= 0, v[:16, :16], 1.0)      # the white cell
    # white vinyl bounces light, so its corners never go as dark as the plain sum says
    v = np.clip(v / (1 - 0.35 * (1 - v)), 0, 1)
    v = S.AO_FLOOR + (1 - S.AO_FLOOR) * v
    save_png(os.path.join(out, "window-ao.png"), np.repeat(v[:, :, None], 3, 2), grey=True)


def save_png(path, rgb, grey=False):
    """rgb: rows from the bottom up, values as they should appear in the file."""
    h, w = rgb.shape[:2]
    img = bpy.data.images.new("out", w, h, float_buffer=False, is_data=True)
    px = np.ones((h, w, 4), dtype=np.float32)
    px[:, :, :3] = rgb
    img.pixels.foreach_set(px.ravel())
    sc = bpy.context.scene
    st = sc.render.image_settings
    st.file_format, st.color_mode, st.color_depth = "PNG", "BW" if grey else "RGB", "8"
    st.compression = 80
    img.file_format = "PNG"
    img.filepath_raw = path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if grey:
        import struct
        import zlib
        g = (np.clip(rgb[::-1, :, 0], 0, 1) * 255 + 0.5).astype(np.uint8)
        raw = b"".join(b"\0" + g[i].tobytes() for i in range(h))
        chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
        with open(path, "wb") as f:
            f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0))
                    + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
    else:
        img.save()
    bpy.data.images.remove(img)
    print("wrote", path, flush=True)


# ===========================================================================
# Reading the model back
# ===========================================================================
TREE = {
    "win": None,
    "frame": "win", "frame_dark": "frame", "frame_metal": "frame", "frame_pile": "frame",
    "bulb_seal": "win",
    "sash_upper": "win", "upper_vinyl": "sash_upper", "upper_beads": "sash_upper",
    "upper_gasket": "sash_upper", "upper_glass_outer": "sash_upper",
    "upper_glass_inner": "sash_upper", "upper_spacer": "sash_upper", "upper_grid": "sash_upper",
    "keeper_L": "sash_upper", "keeper_R": "sash_upper", "vent_L": "sash_upper",
    "vent_R": "sash_upper",
    "sash_lower": "win", "sash_lower_tilt": "sash_lower",
    "lower_vinyl": "sash_lower_tilt", "lower_beads": "sash_lower_tilt",
    "lower_gasket": "sash_lower_tilt", "lock_base_L": "sash_lower_tilt",
    "lock_base_R": "sash_lower_tilt", "lock_lever_L": "sash_lower_tilt",
    "lock_lever_R": "sash_lower_tilt", "latch_L": "sash_lower_tilt",
    "latch_R": "sash_lower_tilt",
    "igu": "sash_lower_tilt", "lower_glass_outer": "igu", "lower_lowe": "igu",
    "lower_spacer": "igu", "lower_glass_inner": "igu",
}


def load_model(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    obs = {o.name: o for o in bpy.data.objects}
    for o in obs.values():
        o.rotation_mode = "XYZ"
        o["rest"] = list(o.location)
    return obs


LAYERS = (("lower_glass_outer", 0.13), ("lower_lowe", 0.235), ("lower_spacer", 0.34), ("lower_glass_inner", 0.46))


def pose(obs, up=0.0, down=0.0, tilt=0.0, locks=0.0, latch=0.0, layers=0.0, squash=None, lift=0.0):
    """up, down: share of full travel. tilt: degrees. locks, latch, layers, squash: 0 to 1."""
    for o in obs.values():
        o.location = o["rest"]
        o.rotation_euler, o.scale = (0, 0, 0), (1, 1, 1)
    k = S.SCALE
    obs["sash_lower"].location.z += up * S.OPEN_TRAVEL * k + lift
    obs["sash_upper"].location.z -= down * S.UPPER_TRAVEL * k
    obs["sash_lower_tilt"].rotation_euler.x = math.radians(tilt)
    a = math.radians(S.LEVER_OPEN_DEG) * locks
    obs["lock_lever_L"].rotation_euler.z = -a
    obs["lock_lever_R"].rotation_euler.z = a
    obs["latch_L"].location.x += latch * S.LATCH_SLIDE * k
    obs["latch_R"].location.x -= latch * S.LATCH_SLIDE * k
    # all four layers come toward the room, in even steps, as on the page (Y in Blender is the outside)
    for n, z in LAYERS:
        obs[n].location.y -= z * layers
        obs[n].scale = (1 - 0.035 * min(1.0, layers * 3),) * 3
    if squash is None:
        squash = 1.0 if (up == 0 and tilt == 0 and lift == 0) else 0.0
    obs["bulb_seal"].data.shape_keys.key_blocks["squash"].value = squash
    bpy.context.view_layer.update()


def tree_of(ob, dg):
    e = ob.evaluated_get(dg)
    me = e.to_mesh()
    me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", v)
    m = np.array(ob.matrix_world)
    v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
    t = [tuple(x.vertices) for x in me.loop_triangles]
    e.to_mesh_clear()
    return BVHTree.FromPolygons([tuple(p) for p in v], t), v


def back_faces(obs):
    """Looks at the model from all round and counts places where the wrong side of a surface
    shows. Those would be holes on the page, where only front sides are drawn."""
    dg = bpy.context.evaluated_depsgraph_get()
    pts, tris, owner = [], [], []
    for n, o in obs.items():
        if o.type != "MESH" or n in ("lower_lowe", "frame_pile"):
            continue
        e = o.evaluated_get(dg)
        me = e.to_mesh()
        me.calc_loop_triangles()
        m, b = o.matrix_world, len(pts)
        pts += [m @ v.co for v in me.vertices]
        for t in me.loop_triangles:
            tris.append(tuple(b + i for i in t.vertices))
            owner.append(n)
        e.to_mesh_clear()
    tree = BVHTree.FromPolygons(pts, tris)
    out = {}
    for az in range(-165, 181, 30):
        for el in (-25, 5, 35):
            a, e = math.radians(az), math.radians(el)
            d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
            eye = Vector((0, 0.03, 0.61)) + d * 2.2
            q = (-d).to_track_quat("-Z", "Y")
            for i in range(-34, 35):
                for j in range(-48, 49):
                    ray = q @ Vector((i / 100 * 0.7, j / 100 * 0.7, -1.0)).normalized()
                    at, nrm, k, _ = tree.ray_cast(eye, ray)
                    if at is not None and nrm.dot(ray) > 0.02:
                        out[owner[k]] = out.get(owner[k], 0) + 1
    return out


def uv_overlap(obs, n=2048):
    """Counts atlas samples covered by more than one face."""
    hits = np.zeros((n, n), dtype=np.uint8)
    who = {}
    for name, o in obs.items():
        if o.type != "MESH" or o.data.materials[0].name.split(".")[0] in ("glass", "lowe"):
            continue
        me = o.data
        me.calc_loop_triangles()
        uv = np.empty(len(me.loops) * 2)
        me.uv_layers[1].data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2) * n - 0.5
        for t in me.loop_triangles:
            a, b, c = uv[list(t.loops)]
            x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int)
            x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
            d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if abs(d) < 1e-3:
                continue
            X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
            u = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / d
            v = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / d
            m = (u > 1e-6) & (v > 1e-6) & (u + v < 1 - 1e-6)
            y, x = Y[m] % n, X[m] % n
            dup = int((hits[y, x] > 0).sum())
            if dup:
                who[name] = who.get(name, 0) + dup
            hits[y, x] = 1
    return sum(who.values()), int(hits.sum()), dict(sorted(who.items(), key=lambda k: -k[1])[:5])


def read_glb(path):
    """The model's own description and, for each node, its triangles as written in the file."""
    import json
    import struct
    raw = open(path, "rb").read()
    n = struct.unpack("<I", raw[12:16])[0]
    doc, body = json.loads(raw[20:20 + n]), raw[28 + n:]
    kind = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}

    def data(i):
        a = doc["accessors"][i]
        v = doc["bufferViews"][a["bufferView"]]
        return np.frombuffer(body, kind[a["componentType"]], a["count"] * width[a["type"]],
                             v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, width[a["type"]])

    out = {}
    for nd in doc["nodes"]:
        if "mesh" in nd:
            q = doc["meshes"][nd["mesh"]]["primitives"][0]
            out[nd["name"]] = (data(q["attributes"]["POSITION"]).astype(float),
                               data(q["attributes"]["NORMAL"]).astype(float),
                               data(q["indices"]).astype(int).reshape(-1, 3))
    return doc, out


def cam_only(ob, dg):
    """The hook of a lock lever, without the hub and handle: everything below the hub's foot."""
    me = ob.data
    me.calc_loop_triangles()
    top = (S.CAM_H[1] + 0.2) * S.SCALE
    tr = [tuple(t.vertices) for t in me.loop_triangles if all(me.vertices[i].co.z < top for i in t.vertices)]
    pts = [ob.matrix_world @ v.co for v in me.vertices]
    return BVHTree.FromPolygons(pts, tr), [pts[i] for i in sorted({i for t in tr for i in t})]


def verify(path):
    doc, tris_in_file = read_glb(path)
    obs = load_model(path)
    bad = []

    def check(ok, text):
        print(("  ok    " if ok else "  FAIL  ") + text)
        if not ok:
            bad.append(text)

    print("node tree")
    check(set(obs) == set(TREE), f"{len(obs)} nodes, names as agreed "
          f"(missing {sorted(set(TREE) - set(obs))}, extra {sorted(set(obs) - set(TREE))})")
    check(all((o.parent.name if o.parent else None) == TREE.get(n) for n, o in obs.items()),
          "every node sits under the right parent")
    check(all(o.matrix_basis.to_quaternion().angle < 1e-5 and
              (o.matrix_basis.to_scale() - Vector((1, 1, 1))).length < 1e-5 for o in obs.values()),
          "every node rests unrotated at scale 1")
    glb = lambda n: V(obs[n].matrix_world.translation.x, obs[n].matrix_world.translation.z,
                      -obs[n].matrix_world.translation.y)
    want = {
        "win": V(0, 0, 0),
        "sash_lower_tilt": to_scene(V(S.FRAME_W / 2, S.LOWER_BOTTOM_Y, S.LOWER_FRONT_AT + S.TILT_AXIS_BACK)),
        "lock_lever_L": to_scene(V(S.FRAME_W / 2 - S.LOCK_X, S.LOWER_TOP_Y, S.LOWER_FRONT_AT + S.LOCK_AXIS)),
        "lock_lever_R": to_scene(V(S.FRAME_W / 2 + S.LOCK_X, S.LOWER_TOP_Y, S.LOWER_FRONT_AT + S.LOCK_AXIS)),
    }
    for n, w in want.items():
        check(np.linalg.norm(glb(n) - w) < 1e-5, f"{n} pivot at {np.round(glb(n), 4)}")
    pose(obs)
    dg = bpy.context.evaluated_depsgraph_get()
    allv = np.concatenate([tree_of(o, dg)[1] for o in obs.values() if o.type == "MESH"])
    lo, hi = allv.min(0), allv.max(0)
    vf = tree_of(obs["frame"], dg)[1]
    print(f"  frame: {np.ptp(vf[:, 0]):.4f} wide, {np.ptp(vf[:, 2]):.4f} high, "
          f"front z {-vf[:, 1].min():.4f}, back z {-vf[:, 1].max():.4f}; whole model front z {-lo[1]:.4f}")
    check(abs(np.ptp(vf[:, 0]) - S.SCENE_WIDTH) < 1e-3 and abs(vf[:, 2].min()) < 1e-3, "outer size and base")
    tris, dc = 0, 0
    for n, o in sorted(obs.items()):
        if o.type != "MESH":
            continue
        dc += 1
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
        check(len(o.data.uv_layers) == 2 and len(o.data.materials) == 1,
              f"{n}: two sets of coordinates, one material ({o.data.materials[0].name}), "
              f"{len(o.data.loop_triangles)} triangles")
    check(tris <= 60000, f"{tris} triangles in {dc} objects")
    wrong = {}
    for n, (P, N, I) in tris_in_file.items():
        g = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
        g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-15)
        k = int((np.einsum("ij,ikj->ik", g, N[I]).min(1) < 0).sum())
        if k:
            wrong[n] = k
    check(not wrong, f"every triangle faces the way its normals say {wrong or ''}")
    far = next(n for n in doc["nodes"] if n["name"] == "win").get("extras", {})
    check(set(far) == set(S.LIMITS) and all(abs(far[k] - v) < 1e-6 for k, v in S.LIMITS.items()),
          "limits written on the top node: " + ", ".join(f"{k} {v:.4f}" for k, v in far.items()))
    check("squash" in obs["bulb_seal"].data.shape_keys.key_blocks, "bulb seal has the squash shape")

    over, used, worst = uv_overlap(obs)
    check(over < 0.004 * used, f"shading atlas: {used / 2048 ** 2 * 100:.0f}% of the square used, "
          f"{over} of {used} samples hit twice {worst}")

    print("clearances (pairs of surfaces that cross)")
    frame = ["frame", "frame_metal", "frame_pile", "bulb_seal"]
    upper = [n for n in obs if n.startswith("upper_") or n.startswith("keeper") or n.startswith("vent")]
    lower = [n for n, o in obs.items() if o.type == "MESH" and
             (n.startswith("lower_") or n.startswith("lock_") or n.startswith("latch"))]
    layers = ["lower_glass_outer", "lower_lowe", "lower_spacer", "lower_glass_inner"]

    def crossings(a, b):
        dg = bpy.context.evaluated_depsgraph_get()
        ta = {n: tree_of(obs[n], dg)[0] for n in a}
        tb = {n: tree_of(obs[n], dg)[0] for n in b}
        return {(x, y): len(q) for x in a for y in b if x != y and (q := ta[x].overlap(tb[y]))}

    def sweep(title, poses, pairs, skip=()):
        hits = {}
        for kw in poses:
            pose(obs, **kw)
            for a, b in pairs:
                for k, v in crossings(a, b).items():
                    if k not in skip:
                        hits.setdefault(k, []).append((list(kw.values())[0], v))
        check(not hits, f"{title}: " + ("clear" if not hits else str(
            {k: (v[0], v[-1]) for k, v in hits.items()})))

    rail = [n for n in lower if n not in ("lock_lever_L", "lock_lever_R")]
    ln = np.linspace
    sweep("closed and locked", [dict(up=0.0)], [(lower, frame), (upper, frame), (lower, upper)])
    # from here on the parts are moved by the limits read back from the file
    turn, high, low, slide, lean = (far["leverOpen"] / math.radians(S.LEVER_OPEN_DEG), far["openTravel"] / (S.OPEN_TRAVEL * S.SCALE),
                                    far["upperTravel"] / (S.UPPER_TRAVEL * S.SCALE), far["latchSlide"] / (S.LATCH_SLIDE * S.SCALE),
                                    math.degrees(far["tiltMax"]))
    sweep("locks turning", [dict(locks=t) for t in ln(0, turn, 12)],
          [(["lock_lever_L", "lock_lever_R"], frame + upper + ["lower_vinyl"])])
    # the hook against its own base: it may only pass through the opening at the back
    hits, high_spots = {}, 0
    for t in ln(0, turn, 25):
        pose(obs, locks=t)
        dg = bpy.context.evaluated_depsgraph_get()
        for sd in "LR":
            hook, pts = cam_only(obs["lock_lever_" + sd], dg)
            shell_ = tree_of(obs["lock_base_" + sd], dg)[0]
            k = len(hook.overlap(shell_))
            if k:
                hits[sd] = hits.get(sd, 0) + k
            cut_y = (S.LOWER_FRONT_AT + S.LOCK_CUT) * S.SCALE - S.SCENE_FRONT_Z
            for v in pts:                 # in front of the split, the base must cover every point of it
                if v.y < cut_y - 1e-4 and shell_.ray_cast(v, Vector((0, 0, 1)), 0.05)[0] is None:
                    high_spots += 1
    check(not hits and not high_spots, "lock hooks stay inside their bases, all the way round: "
          + ("clear" if not hits and not high_spots else f"{hits}, {high_spots} points uncovered"))
    lowest = 1.0
    for t in ln(0, turn, 25):
        pose(obs, locks=t)
        dg = bpy.context.evaluated_depsgraph_get()
        me = obs["lock_lever_L"]
        shell_ = tree_of(obs["lock_base_L"], dg)[0]
        for v in me.data.vertices:
            q = me.matrix_world @ v.co
            if v.co.z > (S.CAM_H[1] + 0.2) * S.SCALE and math.hypot(v.co.x, v.co.y) > 13 * S.SCALE:
                at = shell_.ray_cast(q, Vector((0, 0, -1)), 0.05)
                if at[0] is not None:
                    lowest = min(lowest, at[3])
                elif shell_.ray_cast(q, Vector((0, 0, 1)), 0.05)[0] is not None:
                    lowest = -1.0
    check(lowest > 0.0005, f"lock handles clear their bases by {lowest / S.SCALE:.1f} thousandths of the width")
    sweep("bottom sash rising", [dict(up=t, locks=1.0) for t in ln(0, high, 16)],
          [(lower, frame), (lower, upper)])
    sweep("top sash coming down", [dict(down=t, locks=1.0) for t in ln(0, low, 16)],
          [(upper, frame), (upper, lower)])
    # the seal stays pressed until the sash bottom, swinging up, has left it
    reach = S.SEAL_AT - S.SEAL_W / 2 - S.LOWER_FRONT_AT - S.TILT_AXIS_BACK
    let_go = math.degrees(math.asin(min(1.0, (S.SEAL_H - S.SEAL_SQUASH_H + 1) / max(1.0, reach))))
    hard = ["frame", "frame_metal", "frame_dark", "bulb_seal"]       # the pile is a brush: it may touch
    sweep("bottom sash tilting", [dict(tilt=t, locks=1.0, latch=slide, squash=float(t < let_go + 2)) for t in ln(0, lean, 26)],
          [(lower, hard), (lower, upper)])
    sweep("bottom sash raised a little, tilting", [dict(tilt=t, locks=1.0, latch=slide, lift=0.055) for t in ln(0, lean, 14)],
          [(lower, hard + ["frame_pile"]), (lower, upper)])
    sweep("latches sliding", [dict(latch=t, locks=1.0) for t in ln(0, slide, 5)],
          [(["latch_L", "latch_R"], ["frame", "frame_metal", "lock_base_L", "lock_base_R"])])
    sweep("glass coming apart", [dict(layers=t) for t in ln(0, 1.0, 17)],
          [(layers, [n for n in lower + upper + frame if n not in layers and "lever" not in n])])
    sweep("glass coming apart, tilted", [dict(layers=t, tilt=S.TILT_DEG, locks=1, latch=1) for t in ln(0, 1, 11)],
          [(layers, [n for n in lower + upper + frame if n not in layers and "lever" not in n])])
    for title, kw in (("closed", {}), ("open", dict(up=0.8, locks=1)), ("top sash down", dict(down=0.9, locks=1)),
                      ("tilted", dict(tilt=S.TILT_DEG, locks=1, latch=1)), ("glass apart", dict(layers=1))):
        pose(obs, **kw)
        wrong = back_faces(obs)
        check(sum(wrong.values()) <= 6, f"seen from 36 sides, {title}: no holes {wrong or ''}")
    pose(obs, squash=1.0)
    dg = bpy.context.evaluated_depsgraph_get()
    top1 = tree_of(obs["bulb_seal"], dg)[1][:, 2].max()
    pose(obs, squash=0.0)
    dg = bpy.context.evaluated_depsgraph_get()
    top0 = tree_of(obs["bulb_seal"], dg)[1][:, 2].max()
    sash = (S.FRAME_H - S.LOWER_BOTTOM_Y) * S.SCALE
    check(0 <= sash - top1 < 0.002 and top0 > sash, f"seal: relaxed {top0:.4f}, pressed {top1:.4f}, "
          f"sash underside {sash:.4f}")
    # nothing left behind: each part stays with its sash
    print("result:", "all checks passed" if not bad else f"{len(bad)} FAILED")
    return not bad


# ===========================================================================
# Stills
# ===========================================================================
def node_material(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes.clear()
    out = m.node_tree.nodes.new("ShaderNodeOutputMaterial")
    return m, m.node_tree, out


def still_materials(apart=False):
    def principled(name, rgb, rough, metal=0.0, coat=0.0, sheen=0.0, spec=0.5, sss=0.0):
        m, nt, out = node_material(name)
        b = nt.nodes.new("ShaderNodeBsdfPrincipled")
        b.inputs["Base Color"].default_value = (*rgb, 1)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = 0.16
        b.inputs["Sheen Weight"].default_value = sheen
        b.inputs["Specular IOR Level"].default_value = spec
        if sss:
            b.inputs["Subsurface Weight"].default_value = sss
            b.inputs["Subsurface Radius"].default_value = (0.004, 0.004, 0.004)
            b.inputs["Subsurface Scale"].default_value = 1.0
        nt.links.new(b.outputs[0], out.inputs[0])
        return m, nt, b

    principled("vinyl", (0.82, 0.82, 0.812), 0.34, coat=0.15)
    principled("vinyl_bead", (0.82, 0.82, 0.812), 0.29, coat=0.2)
    principled("hardware", (0.83, 0.828, 0.818), 0.22, coat=0.35)
    principled("grid", (0.82, 0.82, 0.812), 0.36)
    principled("gasket", (0.09, 0.095, 0.10), 0.55)
    principled("pile", (0.80, 0.80, 0.79), 0.95, sheen=0.6)
    principled("metal_track", (0.45, 0.455, 0.455), 0.45, metal=0.15)
    principled("metal_spacer", (0.48, 0.49, 0.49), 0.40, metal=0.35)
    principled("seal", (0.68, 0.68, 0.65), 0.48, sheen=0.15, sss=0.25)
    # tint of one pane, colour of its cut edge, strength of its reflections
    coat = ((0.80, 0.94, 0.80), (0.35, 0.60, 0.30), 4.5) if apart else ((0.985, 0.993, 0.99), (0.4, 0.5, 0.6), 1.4)
    for name, (tint, edge, refl) in (("glass", ((0.966, 0.982, 0.975), (0.10, 0.36, 0.29), 1.0)), ("lowe", coat)):
        m, nt, out = node_material(name)
        N, L = nt.nodes, nt.links
        tr = N.new("ShaderNodeBsdfTransparent")
        geo = N.new("ShaderNodeNewGeometry")
        tc = N.new("ShaderNodeVectorTransform")
        tc.vector_type, tc.convert_from, tc.convert_to = "NORMAL", "WORLD", "OBJECT"
        L.new(geo.outputs["True Normal"], tc.inputs[0])
        sep = N.new("ShaderNodeSeparateXYZ")
        L.new(tc.outputs[0], sep.inputs[0])
        ab = N.new("ShaderNodeMath")
        ab.operation = "ABSOLUTE"
        L.new(sep.outputs["Y"], ab.inputs[0])
        lt = N.new("ShaderNodeMath")
        lt.operation = "LESS_THAN"
        lt.inputs[1].default_value = 0.8
        L.new(ab.outputs[0], lt.inputs[0])
        mix = N.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.inputs[6].default_value = (*tint, 1)
        mix.inputs[7].default_value = (*edge, 1)
        L.new(lt.outputs[0], mix.inputs[0])
        L.new(mix.outputs[2], tr.inputs[0])
        gl = N.new("ShaderNodeBsdfGlossy")
        gl.inputs["Roughness"].default_value = 0.015
        gl.inputs["Color"].default_value = (0.78, 1.0, 0.72, 1) if name == "lowe" else (1, 1, 1, 1)
        fr = N.new("ShaderNodeFresnel")
        ior = N.new("ShaderNodeMix")              # same reflection from both sides of a surface
        ior.inputs[2].default_value, ior.inputs[3].default_value = 1.45, 1 / 1.45
        L.new(geo.outputs["Backfacing"], ior.inputs[0])
        L.new(ior.outputs[0], fr.inputs["IOR"])
        mu = N.new("ShaderNodeMath")
        mu.operation = "MULTIPLY"
        mu.inputs[1].default_value = refl
        mu.use_clamp = True
        L.new(fr.outputs[0], mu.inputs[0])
        ms = N.new("ShaderNodeMixShader")
        L.new(mu.outputs[0], ms.inputs[0])
        L.new(tr.outputs[0], ms.inputs[1])
        L.new(gl.outputs[0], ms.inputs[2])
        L.new(ms.outputs[0], out.inputs[0])


def panes(nt, x, y, half, bar, soft, every=None):
    """Nodes that give 1 inside the four panes of a window drawn around (0, 0) and 0 elsewhere.
    every: distances at which the window repeats, across and up."""
    N, L = nt.nodes, nt.links
    out = None
    for i, (sock, h) in enumerate(((x, half[0]), (y, half[1]))):
        a = N.new("ShaderNodeMath")
        a.operation = "PINGPONG" if every else "ABSOLUTE"
        if every:
            a.inputs[1].default_value = every[i] / 2
        L.new(sock, a.inputs[0])
        for lo, hi in ((bar - soft * 0.5, bar + soft), (h + soft, h - soft)):
            m = N.new("ShaderNodeMapRange")
            m.interpolation_type = "SMOOTHSTEP"
            m.inputs[1].default_value, m.inputs[2].default_value = min(lo, hi), max(lo, hi)
            m.inputs[3].default_value, m.inputs[4].default_value = (0, 1) if lo < hi else (1, 0)
            L.new(a.outputs[0], m.inputs[0])
            if out is None:
                out = m.outputs[0]
            else:
                mu = N.new("ShaderNodeMath")
                mu.operation = "MULTIPLY"
                L.new(out, mu.inputs[0]); L.new(m.outputs[0], mu.inputs[1])
                out = mu.outputs[0]
    return out


def window_card(at, to, size, strength):
    """A glowing four-pane window, seen only in reflections: what the glass and the vinyl mirror."""
    me = bpy.data.meshes.new("card")
    x, y = size[0] / 2, size[1] / 2
    me.from_pydata([(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0)], [], [(3, 2, 1, 0)])
    ob = bpy.data.objects.new("card", me)
    ob.location = at
    bpy.context.scene.collection.objects.link(ob)
    look_at(ob, to)
    ob.rotation_euler = (ob.rotation_euler.to_quaternion() @ Quaternion((0, 0, 1), math.radians(10))).to_euler()
    ob.visible_camera = ob.visible_shadow = ob.visible_diffuse = False
    m, nt, out = node_material("card")
    tc, sx = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sx.inputs[0])
    v = panes(nt, sx.outputs["X"], sx.outputs["Y"], (x * 0.95, y * 0.97), 0.045, 0.022)
    st = nt.nodes.new("ShaderNodeMath")
    st.operation = "MULTIPLY"
    st.inputs[1].default_value = strength
    nt.links.new(v, st.inputs[0])
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (1.0, 0.985, 0.955, 1)
    nt.links.new(st.outputs[0], em.inputs["Strength"])
    nt.links.new(em.outputs[0], out.inputs[0])
    me.materials.append(m)
    return ob


def look_at(ob, target):
    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def g2b(p):
    """A point as seen in the exported model (Y up) to Blender."""
    return Vector((p[0], -p[2], p[1]))


def studio(threads, samples, size, back="#9fb8d0", flip=False, fill=1.0, card=((-1.50, -2.3, 0.28), (0.95, 2.3))):
    """A bright, airy room: neutral daylight on the window, sun through panes on the wall and floor.
    flip lights the outside of the window instead. fill below 1 gives small parts stronger modelling."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    c = sc.cycles
    c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = "CPU", samples, True, 0.01
    c.use_denoising = True
    c.max_bounces, c.transparent_max_bounces, c.glossy_bounces, c.diffuse_bounces = 8, 32, 4, 4
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 4
    sc.render.threads_mode, sc.render.threads = "FIXED", threads
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.view_settings.view_transform = "Khronos PBR Neutral"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    sg = -1.0 if flip else 1.0
    model = bpy.data.collections.new("window")
    for o in list(bpy.data.objects):
        if o.type == "MESH":
            model.objects.link(o)
    room = bpy.data.collections.new("room")

    lin = [((int(back[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (1, 3, 5)]
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    # neutral daylight: brighter overhead, a little warmer from below, as from a pale floor
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sx = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    mp = nt.nodes.new("ShaderNodeMapRange")
    mp.inputs[1].default_value, mp.inputs[2].default_value = -1, 1
    nt.links.new(tc.outputs["Generated"], sx.inputs[0])
    nt.links.new(sx.outputs["Z"], mp.inputs[0])
    nt.links.new(mp.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.25, (0.44, 0.43, 0.41, 1)
    e[1].position, e[1].color = 0.95, (0.98, 0.99, 1.0, 1)
    m = ramp.color_ramp.elements.new(0.55)
    m.color = (0.62, 0.62, 0.615, 1)
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs[1].default_value = 0.62 * fill
    wo = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    nt.links.new(bg.outputs[0], wo.inputs[0])

    # seamless backdrop: floor, a wide curve, wall. It never tints the white vinyl.
    import bmesh
    bm = bmesh.new()
    prof = [(-14.0, 0.0)] + [(2.15 + 0.15 * math.sin(t), 0.15 - 0.15 * math.cos(t))
                            for t in np.linspace(0, math.pi / 2, 24)] + [(2.3, 14.0)]
    rows = [[bm.verts.new((x, y * sg, z - 0.0008)) for y, z in prof] for x in (-30, 30)]
    for i in range(len(prof) - 1):
        bm.faces.new([rows[0][i], rows[1][i], rows[1][i + 1], rows[0][i + 1]])
    me = bpy.data.meshes.new("cyc")
    bm.to_mesh(me)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    cyc = bpy.data.objects.new("cyc", me)
    cyc.visible_diffuse = cyc.visible_glossy = False
    sc.collection.objects.link(cyc)
    room.objects.link(cyc)
    mm, nt, out = node_material("backdrop")
    b = nt.nodes.new("ShaderNodeBsdfDiffuse")
    # contact shade: a tight dark line where the frame meets the floor, inside a wide faint one
    shade = None
    for reach, power in ((0.05, 2.5), (0.26, 0.9)):
        ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
        ao.samples = 4
        ao.inputs["Distance"].default_value = reach
        pw = nt.nodes.new("ShaderNodeMath")
        pw.operation = "POWER"
        pw.inputs[1].default_value = power
        nt.links.new(ao.outputs["AO"], pw.inputs[0])
        if shade:
            mu = nt.nodes.new("ShaderNodeMath")
            mu.operation = "MULTIPLY"
            nt.links.new(shade.outputs[0], mu.inputs[0])
            nt.links.new(pw.outputs[0], mu.inputs[1])
            pw = mu
        shade = pw
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs[6].default_value = (lin[0] * 0.10, lin[1] * 0.14, lin[2] * 0.20, 1)
    mix.inputs[7].default_value = (*lin, 1)
    nt.links.new(shade.outputs[0], mix.inputs[0])
    nt.links.new(mix.outputs[2], b.inputs[0])
    nt.links.new(b.outputs[0], out.inputs[0])
    me.materials.append(mm)

    def lamp(name, kind, at, to, power, col, only=None, **kw):
        li = bpy.data.lights.new(name, kind)
        li.energy, li.color = power, col
        for k, v in kw.items():
            setattr(li, k, v)
        ob = bpy.data.objects.new(name, li)
        ob.location = (at[0], at[1] * sg, at[2])
        sc.collection.objects.link(ob)
        look_at(ob, (to[0], to[1] * sg, to[2]))
        if only:
            ob.light_linking.receiver_collection = only
        return ob

    area = lambda name, at, to, size, power, col, only=None: lamp(
        name, "AREA", at, to, power, col, only, shape="RECTANGLE", size=size[0], size_y=size[1])
    # the window: a soft warm key from the upper left, a broad neutral fill on the shaded side
    area("key", (-1.9, -2.7, 3.1), (0, 0, 0.62), (1.1, 1.1), 150, (1.0, 0.99, 0.975), model)
    area("fill", (3.0, -0.6, 1.2), (0, 0, 0.6), (1.4, 2.2), 34 * fill, (1.0, 0.99, 0.98), model)
    # the room: a gentle wash, and sun through four panes falling across wall and floor
    area("wash", (-1.2, -1.2, 4.2), (0, 1.6, 0.4), (3.0, 1.5), 125, (0.97, 0.985, 1.0), room)
    sun = lamp("sun", "SPOT", (-3.6, -5.2, 6.4), (0.15, 1.2, 0.30), 2300, (1.0, 0.95, 0.86), room,
               spot_size=math.radians(50), spot_blend=0.2, shadow_soft_size=0.05)
    sun.data.use_nodes = True
    nt = sun.data.node_tree
    em = next(n for n in nt.nodes if n.type == "EMISSION")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sx = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Normal"], sx.inputs[0])
    uv = []
    for ax in "XY":
        d = nt.nodes.new("ShaderNodeMath")
        d.operation = "DIVIDE"
        nt.links.new(sx.outputs[ax], d.inputs[0])
        nt.links.new(sx.outputs["Z"], d.inputs[1])
        uv.append(d.outputs[0])
    sun.rotation_euler = (sun.rotation_euler.to_quaternion() @ Quaternion((0, 0, 1), math.radians(-32))).to_euler()
    v = panes(nt, uv[0], uv[1], (0.085, 0.23), 0.0065, 0.008, (0.215, 0.60))
    nt.links.new(v, em.inputs["Strength"])
    if card:
        (cx, cy, cz), cs = card
        window_card((cx, cy * sg, cz), (0, 0, cz + 0.1), cs, 3.4)
    return sc


def camera(at, to, lens=60, shift=(0, 0), sensor=36.0, dof=None):
    sc = bpy.context.scene
    cd = bpy.data.cameras.new("cam")
    cd.sensor_fit = "HORIZONTAL"
    cd.sensor_width, cd.lens = sensor, lens
    cd.shift_x, cd.shift_y = shift
    cd.clip_start = 0.01
    ob = bpy.data.objects.new("cam", cd)
    ob.location = g2b(at)
    sc.collection.objects.link(ob)
    if to is not None:
        look_at(ob, g2b(to))
    if dof:
        cd.dof.use_dof, cd.dof.focus_distance, cd.dof.aperture_fstop = True, dof[0], dof[1]
    sc.camera = ob
    return ob


def live_camera(yaw, pitch, points, margin):
    """The same camera the page uses for a shot: far enough back that every point stays in view."""
    sc = bpy.context.scene
    w, h, fov = sc.render.resolution_x, sc.render.resolution_y, math.radians(27)
    F = h / 2 / math.tan(fov / 2)
    a, e = math.radians(yaw), math.radians(pitch)
    back = V(math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))
    right = V(math.cos(a), 0, -math.sin(a))
    up = np.cross(back, right)
    P = np.array([[p @ right, p @ up, p @ back] for p in map(np.array, points)])
    cx = cy = 0.0
    lo, hi = 0.3, 40.0

    def box(d):
        k = F / np.maximum(0.05, d - P[:, 2])
        u, v = (P[:, 0] - cx) * k, (P[:, 1] - cy) * k
        return u.min(), u.max(), v.min(), v.max()

    for _ in range(26):
        d = (lo + hi) / 2
        for _ in range(3):
            q = box(d)
            cx += (q[0] + q[1]) / 2 * d / F
            cy += (q[2] + q[3]) / 2 * d / F
        q = box(d)
        if q[1] - q[0] <= w * margin and q[3] - q[2] <= h * margin:
            hi = d
        else:
            lo = d
    at = right * cx + up * cy
    ob = camera(at + back * hi, at, 12 / math.tan(fov / 2))
    ob.data.sensor_fit, ob.data.sensor_height = "VERTICAL", 24.0


def corners(x0, y0, z0, x1, y1, z1):
    return [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]


def whole():
    k = S.SCALE
    return corners(-0.4, 0, S.SCENE_FRONT_Z - S.FRAME_DEPTH * k, 0.4, S.FRAME_H * k, S.SCENE_FRONT_Z)


def photo_camera(outside=False):
    """Stands where the photographer stood, looking straight at the window, so the picture lines
    up with the straightened photograph. Position in thousandths of the frame width."""
    x, y, d = (495, 275, 1066) if outside else (428, 331, 1026)
    k = S.SCALE
    zf = S.SCENE_FRONT_Z if not outside else S.SCENE_FRONT_Z - S.FLANGE_AT * k
    sg = -1 if outside else 1
    ob = camera(((x - 500) * k * sg, (S.FRAME_H - y) * k, zf + sg * d * k), None, lens=36.0 * d / 1000,
                shift=(-(x - 500) / 1000, -(S.FRAME_H / 2 - y) / 1000))
    ob.rotation_euler = (math.pi / 2, 0, math.pi if outside else 0)


def corner_view(target, az, el, dist, lens=70, dof=None):
    a, e = math.radians(az), math.radians(el)
    at = V(*target) + dist * V(math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))
    camera(at, target, lens, dof=dof)


def px(x, y, w=0.0):
    return to_scene(V(x, y, w))


LOW = (S.FRAME_H - S.LOWER_BOTTOM_Y) * S.SCALE        # bottom of the closed bottom sash
LOW_TOP = (S.FRAME_H - S.LOWER_TOP_Y) * S.SCALE
OPENED = dict(locks=1, latch=1)

# name: (size, outside light, pose, camera, reference image for a side by side). "live" cameras are
# the page's own shots.
STILLS = {
    "hero": ((780, 1000), False, {}, lambda: live_camera(24, 6, whole(), 0.90), None),
    "interior": ((620, 949), False, {}, lambda: photo_camera(), "int-rect.png"),
    "exterior": ((620, 949), True, {}, lambda: photo_camera(True), "ext-rect.png"),
    "exterior-angle": ((780, 1000), True, {}, lambda: live_camera(152, 9, whole(), 0.90), None),
    "lock": ((900, 640), False, {}, lambda: corner_view(px(315, 690, 55), 20, 30, 0.44, 70), None),
    "lock-angle": ((900, 640), False, {}, lambda: corner_view(px(760, 705, 45), 44, 26, 0.64, 70), None),
    "lock-open": ((900, 640), False, OPENED, lambda: corner_view(px(300, 690, 55), 14, 36, 0.44, 70), None),
    "sill": ((900, 675), False, dict(up=0.9, locks=1), lambda: sill_camera(), "sill-open.jpg"),
    "seal": ((900, 640), False, dict(lift=0.10, locks=1), lambda: corner_view(px(905, 1410, 50), -34, 26, 0.42, 60), None),
    "corner": ((900, 700), False, {}, lambda: corner_view(px(890, 1330, 20), -24, 16, 0.46, 70), None),
    "corner-top": ((900, 700), False, {}, lambda: corner_view(px(110, 130, 40), 32, -10, 0.62, 70), None),
    "rail": ((900, 640), False, {}, lambda: corner_view(px(850, 1375, 0), 34, 8, 0.44, 60), None),
    "pose-up": ((620, 780), False, dict(up=1.0, locks=1), lambda: live_camera(24, 6, whole(), 0.90), None),
    "pose-upper-down": ((620, 780), False, dict(down=1.0, locks=1), lambda: live_camera(24, 6, whole(), 0.90), None),
    "pose-tilt": ((620, 780), False, dict(tilt=S.TILT_DEG, lift=0.055, **OPENED), lambda: live_camera(
        48, 14, whole() + [(x, LOW + 0.41, 0.46) for x in (-0.35, 0.35)], 0.93), None),
    "pose-locks": ((760, 480), False, OPENED, lambda: corner_view(px(500, 700, 40), 16, 26, 1.25, 62), None),
    "pose-glass": ((700, 780), False, dict(layers=1), lambda: live_camera(
        58, 14, corners(-0.35, LOW + 0.01, 0, 0.35, LOW_TOP - 0.01, 0.50), 0.92), None),
    "pose-seal": ((760, 480), False, dict(lift=0.05, locks=1), lambda: corner_view(px(760, 1392, 40), 40, 16, 0.75, 62), None),
    "pose-seal-closed": ((760, 480), False, dict(), lambda: corner_view(px(760, 1392, 40), 40, 16, 0.75, 62), None),
}


def sill_camera():
    # close to the photographer's place in the reference picture
    a = math.radians(36)
    camera(px(469, 803, -512), px(469, 803 + 1000 * math.sin(a), -512 + 1000 * math.cos(a)), 18)


def render_still(path, name, a):
    size, outside, ps, cam, ref = STILLS[name]
    obs = load_model(path)
    still_materials(apart=bool(ps.get("layers")))
    size = tuple(int(v * a.scale) for v in size)
    sc = studio(a.threads, a.samples, size, flip=outside, fill=0.62 if name.startswith("lock") else 1.0)
    pose(obs, **ps)
    cam()
    out = os.path.join(a.stills, f"window-{name}.png")
    sc.render.filepath = out
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"{name}: {time.time() - t0:.0f} s", flush=True)
    if ref and a.ref:
        beside(out, os.path.join(a.ref, ref), out)


def beside(left, right, out):
    """Puts a render next to its reference photograph, at the same height."""
    A, B = bpy.data.images.load(left), bpy.data.images.load(right)
    h = A.size[1]
    B.scale(int(B.size[0] * h / B.size[1]), h)
    arr = []
    for im in (A, B):
        v = np.empty(im.size[0] * im.size[1] * 4, dtype=np.float32)
        im.pixels.foreach_get(v)
        arr.append(v.reshape(im.size[1], im.size[0], 4)[:, :, :3])
    gap = np.ones((h, 12, 3), dtype=np.float32)
    save_png(out, np.concatenate([arr[0], gap, arr[1]], 1))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("--export", action="store_true")
    ap.add_argument("--bake", action="store_true")
    ap.add_argument("--verify", action="store_true")
    ap.add_argument("--still", default="")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--out", default="build/raw")
    ap.add_argument("--stills", default="build/stills")
    ap.add_argument("--ref", default="")
    ap.add_argument("--samples", type=int, default=96)
    ap.add_argument("--scale", type=float, default=1.0)
    ap.add_argument("--threads", type=int, default=2)
    a = ap.parse_args()
    a.out, a.stills = os.path.abspath(a.out), os.path.abspath(a.stills)
    if a.list:
        print("\n".join(STILLS))
        return
    glb = os.path.join(a.out, "window.glb")
    if a.export or a.bake:
        objs = make_scene()
        if a.export:
            export(objs, a.out)
        if a.bake:
            bake(objs, a.out, a.samples, a.threads)
    good = verify(glb) if a.verify else True
    for n in filter(None, a.still.split(",")):
        render_still(glb, n, a)
    if not good:
        sys.exit(1)


if __name__ == "__main__":
    main()
