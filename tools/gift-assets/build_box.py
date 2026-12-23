"""Builds the gift box: model, occlusion map, detail textures, tag artwork, stills.

    python build_box.py --out DIR [--stills DIR] [--fonts DIR] [--logo PNG] STEP [STEP ...]

Steps, in order:
    textures   linen and satin relief, linen roughness
    tag        tag artwork (needs Node with Playwright)
    model      gift.glb and gift-ao.png
    verify     opens gift.glb again and checks names, pivots, shape keys, clearances
    stills     pictures of the finished file on the navy stage (--shots a,b --scale 0.5 --spp 32)

All sizes live in box_spec.py. Needs Blender as a Python module (bpy) and numpy.
The ribbon is a small cloth simulation written here, so the folds come from
the ribbon being gathered, not from drawing. Results are cached in DIR/cache;
delete that folder or pass --fresh to run it again.
"""
import argparse, hashlib, json, math, os, struct, subprocess, sys, tempfile, time, zlib
import numpy as np

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import box_spec as S

REPO = os.path.dirname(os.path.dirname(HERE))
TAU = 2 * math.pi


# =========================================================== small helpers
def unit(a):
    a = np.asarray(a, float)
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def ease(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def rot(axis, a):
    c, s = math.cos(a), math.sin(a)
    return np.array({"x": [[1, 0, 0], [0, c, -s], [0, s, c]],
                     "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]],
                     "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis])


def save_png(path, img):
    """img: float 0..1 or uint8, HxW or HxWx3, first row on top."""
    if img.dtype != np.uint8:
        img = (np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)
    h, w = img.shape[:2]
    kind = 0 if img.ndim == 2 else 2
    raw = b"".join(b"\0" + img[y].tobytes() for y in range(h))

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, kind, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


# =========================================================== cloth: a ribbon strip
class Strip:
    """A thin ribbon that does not stretch and wants to lie flat.

    Grid of nu points along by nv across. Position based dynamics with many
    small steps. Bending only pushes outward, so it folds but never kinks shut.
    """

    def __init__(self, X, du, dv, bend_u=6e-9, bend_v=6e-9, shear=1e-8, stretch=0.0,
                 far=((6, 2e-8, .995), (12, 4e-8, .985)), far_v=()):
        self.P, self.Q = X.copy(), X.copy()
        self.W = np.ones(X.shape[:2])
        self.du, self.dv = du, dv
        nu, nv = X.shape[:2]
        self.sets = []
        A = slice(None)

        def pairs(n, skip, comp, rest, along, push):
            for p in range(2 * skip):
                m = (n - skip - p + 2 * skip - 1) // (2 * skip)
                if m <= 0:
                    continue
                a, b = slice(p, p + 2 * skip * m, 2 * skip), slice(p + skip, p + 2 * skip * m + skip, 2 * skip)
                self.sets.append(((a, A), (b, A), rest, comp, push) if along else ((A, a), (A, b), rest, comp, push))
        pairs(nu, 1, stretch, du, True, False)
        pairs(nv, 1, stretch, dv, False, False)
        d = math.hypot(du, dv)
        for p in (0, 1):
            m = (nu - p) // 2
            a, b = slice(p, p + 2 * m, 2), slice(p + 1, p + 2 * m, 2)
            self.sets.append(((a, slice(0, -1)), (b, slice(1, None)), d, shear, False))
            self.sets.append(((a, slice(1, None)), (b, slice(0, -1)), d, shear, False))
        pairs(nu, 2, bend_u, 2 * du, True, True)
        pairs(nv, 2, bend_v, 2 * dv, False, True)
        for sk, comp, mn in far:
            pairs(nu, sk, comp, sk * du * mn, True, True)
        for sk, comp, mn in far_v:
            pairs(nv, sk, comp, sk * dv * mn, False, True)

    def step(self, g, damp, collide=None, h2=1 / 360000.0):
        V = (self.P - self.Q) * damp
        self.Q = self.P.copy()
        self.P = self.P + (V + np.asarray(g) * h2) * (self.W[..., None] > 0)
        for a, b, rest, comp, push in self.sets:
            pa, pb = self.P[a], self.P[b]
            wa, wb = self.W[a], self.W[b]
            D = pb - pa
            L = np.sqrt((D * D).sum(-1)) + 1e-12
            C = L - rest
            if push:
                C = np.minimum(C, 0)
            D *= (C / (wa + wb + comp / h2 + 1e-12) / L)[..., None]
            self.P[a] = pa + D * wa[..., None]
            self.P[b] = pb - D * wb[..., None]
        if collide:
            collide(self)

    def pin(self, sl, X):
        self.W[sl] = 0
        self.P[sl] = X
        self.Q[sl] = X


def pleat(x, k=.75):
    return np.arcsin(k * np.cos(TAU * x)) / math.asin(k)


def gathered(c, t, w, v, width, pinch, n, phase, amp):
    """One row of ribbon points squeezed into pleats."""
    t = unit(t)
    w = unit(np.asarray(w, float) - t * np.dot(w, t))
    nrm = np.cross(t, w)
    return np.asarray(c)[None] + w[None] * (v[:, None] * width / 2 * pinch) + nrm[None] * (amp * pleat(v * n / 2 + phase))[:, None]


def even(p, n):
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    return np.stack([np.interp(np.linspace(0, s[-1], n), s, p[:, k]) for k in range(p.shape[1])], 1), s[-1]


def sim_loop(o, under=None, nu=96, nv=23, steps=5000):
    """One bow loop: both ends gathered in the knot, the rest free. Returns rest and loosened shapes.

    under: height of whatever lies below the loosened loop, in bow space."""
    L, W = o["L"], o["W"]
    v = np.linspace(-1, 1, nv)
    du, dv = L / (nu - 1), W / (nv - 1)
    gap = .020
    end = np.array([0., 0, gap])
    e0 = np.array([math.cos(o["th0"]), 0, math.sin(o["th0"])])
    e1 = np.array([math.cos(o["th1"]), 0, math.sin(o["th1"])])
    T = np.linspace(0, 1, 1200)[:, None]
    lo, hi = .1 * L, 3 * L
    for _ in range(40):
        H = (lo + hi) / 2
        p = 3 * (1 - T) ** 2 * T * e0 * H * .95 + 3 * (1 - T) * T * T * (end + e1 * H * 1.05) + T ** 3 * end
        c, ln = even(p, nu)
        lo, hi = (H, hi) if ln < L else (lo, H)
    X = c[:, None] + np.stack([np.zeros(nv), v * W / 2, np.zeros(nv)], 1)[None]
    X = X + np.random.default_rng(o["seed"]).normal(0, 2e-4, X.shape)
    st = Strip(X, du, dv)
    k = 4
    amp = .0112 * W / .11
    wd = np.array([0, math.cos(o["roll"]), math.sin(o["roll"])])

    def ends(pinch, amp, c0, c1, th0, th1):
        t0 = unit([math.cos(th0), math.sin(o["yaw0"]), math.sin(th0)])
        t1 = unit([math.cos(th1), math.sin(o["yaw1"]), math.sin(th1)])
        a = np.stack([gathered(c0 + t0 * du * i, t0, wd, v, W, pinch, o["pleats"], o["ph0"], amp) for i in range(k)])
        b = np.stack([gathered(c1 + t1 * du * (k - 1 - i), t1, wd, v, W, pinch, o["pleats"], o["ph1"], amp) for i in range(k)])
        return a, b
    rise, sink = math.sin(o["lift"]), math.cos(o["lift"])

    def lidtop(s):
        floor = (-S.KNOT_Z + .0105 - s.P[..., 0] * rise) / sink + .010         # the lid, seen from the loop
        low = (s.P[..., 2] < floor) & (s.W > 0)
        s.P[..., 2] = np.where(low, floor, s.P[..., 2])

    def on_tails(s):
        lidtop(s)
        q = to_bow(s.P, o)
        s.P[..., 2] += np.maximum(0, under(q[..., 0], q[..., 1]) + .0075 - q[..., 2]) * (s.W > 0)
    A0, A1 = X[:k].copy(), X[-k:].copy()
    B0, B1 = ends(o["pinch"], amp, np.zeros(3), end, o["th0"], o["th1"])
    for i in range(steps):
        q = ease(i / (steps * .45))
        st.pin(slice(0, k), A0 * (1 - q) + B0 * q)
        st.pin(slice(-k, None), A1 * (1 - q) + B1 * q)
        st.step((0, 0, -.15 * o["grav"]), .985 if i < steps * .6 else .96, lidtop)
    rest = st.P.copy()
    # let go: the gathers open, the two strands slide apart and the loop flops down and out
    C0, C1 = ends(min(1, o["pinch"] * 1.9), amp * .85, np.array([.026, 0, -.012]), np.array([.020, .008, gap - .002]),
                  o["th0"] - .30 - .6 * o["lift"], o["th1"] * .30 - 1.2 * o["lift"])
    n2 = 2600
    for i in range(n2):
        q = ease(i / (n2 * .6))
        st.pin(slice(0, k), B0 * (1 - q) + C0 * q)
        st.pin(slice(-k, None), B1 * (1 - q) + C1 * q)
        st.step((0, 0, -4.0), .985, on_tails if under else lidtop)
    return rest, st.P.copy()


def to_bow(P, o, open_=0.0):
    """Loop space to bow space: mirror, lift, turn, and sit it just inside the knot."""
    P = P.copy()
    P[..., 2] -= .010
    P = P @ rot("y", -o["lift"]).T
    P[..., 0] += .014
    P = P @ rot("z", -o["turn"]).T
    if o["side"] < 0:
        P[..., 0] *= -1
    return P


def lid_collide(offset, half):
    r = S.LID_EDGE_R

    def f(s):
        p = s.P
        q = np.stack([np.clip(p[..., 0], -half + r, half - r), np.clip(p[..., 1], -half + r, half - r),
                      np.minimum(p[..., 2], -r)], -1)
        d = p - q
        L = np.linalg.norm(d, axis=-1)
        inside = L < 1e-9
        d = np.where(inside[..., None], np.array([0, 0, 1.0]), d / np.maximum(L, 1e-9)[..., None])
        tgt = q + d * (r + offset)
        tgt[..., 2] = np.where(inside, offset, tgt[..., 2])
        hit = (L < r + offset) & (s.W > 0)
        s.P = np.where(hit[..., None], tgt, p)
        s.Q = np.where(hit[..., None], s.Q + (s.P - s.Q) * .75, s.Q)       # drag along the lid
    return f


def sim_tail(o, nu=90, nv=23, steps=5200):
    """One tail, in bow space moved down so the lid top is z = 0."""
    L, W = o["L"], o["W"]
    v = np.linspace(-1, 1, nv)
    du, dv = L / (nu - 1), W / (nv - 1)
    s = np.linspace(0, L, nu * 4)
    head = o["heading"] + o["bend"] * (s / L - .25)
    x, y = np.cumsum(np.sin(head)) * L / (nu * 4), np.cumsum(-np.cos(head)) * L / (nu * 4)
    z0 = S.KNOT_Z - .029
    z = z0 * (1 - ease(s / (.34 * L))) + o["arch"] * np.sin(np.clip(s / (.44 * L), 0, 1) * math.pi) ** 1.3 + .0055 \
        + o["wave"] * np.sin(np.clip((s - .40 * L) / (.30 * L), 0, 1) * math.pi) ** 2
    c, ln = even(np.stack([x, y, z], 1), nu)
    c = (c - c[0]) * (L / ln) + c[0]
    h0 = np.array([math.sin(o["heading"]), -math.cos(o["heading"]), 0])
    c[:, :2] += h0[:2] * -.012                 # starts well inside the knot
    c[:, 0] += math.copysign(.010, o["heading"])
    side = np.stack([np.cos(np.interp(np.linspace(0, L, nu), s, head)), np.sin(np.interp(np.linspace(0, L, nu), s, head)),
                     np.zeros(nu)], 1)
    ro = o["roll"] * np.cos(np.linspace(0, 1, nu) * math.pi * 1.6) * ease(1.25 - np.linspace(0, 1.4, nu)) * (.25 + .75 * ease(np.linspace(0, 1, nu) / .22))
    up = np.array([0, 0, 1.0])
    X = c[:, None] + (side * np.cos(ro)[:, None] + up * np.sin(ro)[:, None])[:, None] * (v * W / 2)[None, :, None]
    X = X + np.random.default_rng(o["seed"]).normal(0, 2e-4, X.shape)
    st = Strip(X, du, dv, far=((6, 6e-8, .985), (14, 1.5e-7, .95)))
    k = 7                                       # held narrow until it is out from under the wrap
    t0 = unit(h0 + np.array([0, 0, .06]))
    A = X[:k].copy()

    def root(pinch, amp, shift):
        return np.stack([gathered(c[0] + shift + t0 * du * i, t0, side[0] + up * math.tan(o["roll"] * .25), v, W, pinch, 2.5, .2 + o["seed"] * .13, amp)
                         for i in range(k)])
    B = root(.20, .0095, np.zeros(3))
    hit = lid_collide(.0064, S.BOX_W / 2 + S.LID_OVER)
    for i in range(steps):
        q = ease(i / (steps * .4))
        st.pin(slice(0, k), A * (1 - q) + B * q)
        st.step((0, 0, -o["grav"]), .985 if i < steps * .7 else .95, hit)
    rest = st.P.copy()
    C = root(.46, .0085, h0 * .034 + np.array([0, 0, -.004]))
    for i in range(1200):
        q = ease(i / 800)
        st.pin(slice(0, k), B * (1 - q) + C * q)
        st.step((0, 0, -.55), .985, hit)
    return rest, st.P.copy()


def knot_shape(nu=44, nv=27, plug=((.30, .93), (.15, .86), (.02, .82))):
    """The wrap round the middle: a ribbon squeezed narrow, its pleats lying over one another.

    plug: rows that turn in at both ends, (share of the radius, share of the half width),
    so the knot is closed however far the box is turned.
    """
    th = np.linspace(0, TAU, nu)[:, None]
    m = len(plug)
    v = np.r_[-np.ones(m), np.linspace(-1, 1, nv), np.ones(m)][None]
    front = .5 + .5 * np.cos(th - 2.1 * math.pi / 2 * 1.35)        # fullest toward the customer and up
    r = 1 - .20 * np.abs(v) ** 3 - .34 * ease((np.abs(v) - .86) / .14)
    lift = 0
    for p0, sl, ph, amp, soft in ((-.58, .22, -1.0, .0056, .40), (.02, .34, -.75, .0078, .46), (.60, .20, -.5, .0060, .40)):
        d = v - (p0 + sl * np.sin(th + ph) + .04 * np.sin(2 * th + 2 * ph))
        lift = lift + amp * np.where(d < 0, np.exp(-(d / soft) ** 2), np.exp(-(d / .075) ** 2)) * (.55 + .45 * front)
    lift = lift * (1 - ease((np.abs(v) - .80) / .20))
    half = S.KNOT_HALF * (.90 + .14 * front)
    ry, rz = S.KNOT_R * 1.10, S.KNOT_R
    r = r * np.ones_like(th)
    x = v * half
    for i, (share, inn) in enumerate(plug):
        ruck = 1 + .16 * np.sin(5 * th[:, 0] + i) * (share > .1)
        for col, sg in ((m - 1 - i, -1), (m + nv + i, 1)):
            r[:, col] = share * ruck
            x[:, col] = sg * inn * half[:, 0]
    x = x + .0045 * np.sin(th + .5) - .0015
    vv = v.copy()
    vv[0, :m], vv[0, -m:] = -1 - .1 * np.arange(m, 0, -1), 1 + .1 * np.arange(1, m + 1)
    return np.stack([x, np.cos(th) * (ry * r + lift), np.sin(th) * (rz * r + lift)], -1), th, vv


def ironed(P, n=14, hold=12):
    """Takes sharp little creases out of the free part of a tail, along its length."""
    k = ease((np.arange(len(P)) - hold) / 10)[:, None, None]
    for _ in range(n):
        Q = P.copy()
        Q[1:-1] = P[1:-1] * .5 + (P[:-2] + P[2:]) * .25
        P = P + (Q - P) * k
    return P


def curl(P, start, turn):
    """Rolls the end of a ribbon up out of its own plane. start: where it begins, 0..1 along; turn: total angle."""
    P = P.copy()
    n, mid = len(P), P.shape[1] // 2
    i0, ref = int(start * n), int(.3 * n)
    face = np.cross(P[ref, -1] - P[ref, 0], P[ref + 1, mid] - P[ref, mid])[2]
    sg = 1 if face > 0 else -1                  # the side that faces up on the lid is the side it rolls toward
    for i in range(i0, n - 1):
        w = unit(P[i, -1] - P[i, 0]) * sg
        f = (i - i0) / max(1, n - 1 - i0)
        a = turn * (1.6 * f + .2) / (n - 1 - i0)
        K = np.array([[0, -w[2], w[1]], [w[2], 0, -w[0]], [-w[1], w[0], 0]])
        R = np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K
        P[i + 1:] = (P[i + 1:] - P[i, mid]) @ R.T + P[i, mid]
    return P


def outline_angles(P):
    """Turn between neighbouring segments along each lengthwise line of points, in degrees (0 at both ends)."""
    d = unit(np.diff(P, axis=0))
    a = np.degrees(np.arccos(np.clip((d[1:] * d[:-1]).sum(-1), -1, 1)))
    return np.pad(a, ((1, 1), (0, 0)))


def spread(fn, n, floor=.35):
    """n places along a ribbon, close together where it bends. fn: 0..1 -> points."""
    u = np.linspace(0, 1, 500)
    a = np.max([np.maximum(outline_angles(q)[:, [0, -1]].max(1), .4 * outline_angles(q).max(1)) for q in fn(u)], 0)      # the edges count most
    a = np.convolve(np.pad(a, 12, mode="edge"), np.hanning(25) / np.hanning(25).sum(), "valid")
    a = np.maximum(a, floor * a.mean())
    c = np.r_[0, np.cumsum((a[1:] + a[:-1]) / 2)]
    return np.interp(np.linspace(0, c[-1], n), c, u)


def height_of(sheets, cell=.004, reach=.70):
    """Highest point of some ribbons over every spot of the lid, slightly spread. Returns a look-up in x, y."""
    n = int(2 * reach / cell)
    G = np.full((n, n), -1.0)
    for P in sheets:
        u, v = np.meshgrid(np.linspace(0, 1, 500), np.linspace(0, 1, 80), indexing="ij")
        q = sample(P, u, v).reshape(-1, 3)
        q = q[np.linalg.norm(q[:, :2], axis=1) > .062]
        i, j = ((q[:, :2] + reach) / cell).astype(int).clip(0, n - 1).T
        np.maximum.at(G, (i, j), q[:, 2])
    for _ in range(3):
        G = np.max([np.roll(G, k, a) for a in (0, 1) for k in (-1, 0, 1)], 0)

    def f(x, y):
        i, j = ((x + reach) / cell).astype(int).clip(0, n - 1), ((y + reach) / cell).astype(int).clip(0, n - 1)
        return G[i, j]
    return f


def cached(out, key, fn, spec, fresh=False):
    import inspect
    src = "".join(inspect.getsource(f) for f in (Strip, gathered, pleat, lid_collide, sim_loop if "th0" in spec else sim_tail))
    tag = hashlib.sha1((src + repr(spec) + repr([S.KNOT_Z, S.KNOT_HALF, S.KNOT_R, S.LID_OVER, S.RIB_W])).encode()).hexdigest()[:12]
    d = os.path.join(out, "cache")
    os.makedirs(d, exist_ok=True)
    f = os.path.join(d, f"{key}-{tag}.npz")
    if fresh or not os.path.exists(f):
        t = time.time()
        r = fn()
        r = r if isinstance(r, tuple) else (r,)
        np.savez(f, *r)
        print(f"  shaped {key} in {time.time() - t:.1f} s")
    z = np.load(f)
    return [z[n] for n in z.files]


def sample(P, u, v):
    """Smooth look-up in a grid of points. u, v in 0..1, any matching shapes."""
    nu, nv = P.shape[:2]

    def cr(t):
        t2, t3 = t * t, t * t * t
        return ((-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2)
    fu, fv = np.clip(u, 0, 1) * (nu - 1), np.clip(v, 0, 1) * (nv - 1)
    iu, iv = np.minimum(fu.astype(int), nu - 2), np.minimum(fv.astype(int), nv - 2)
    wu, wv = cr(fu - iu), cr(fv - iv)
    ext = np.pad(P, ((1, 1), (1, 1), (0, 0)), mode="reflect", reflect_type="odd")
    r = 0
    for a in range(4):
        for b in range(4):
            r = r + ext[iu + a, iv + b] * (wu[a] * wv[b])[..., None]
    return r


def soften(P, n=2, keep=0):
    for _ in range(n):
        Q = P.copy()
        Q[1:-1] = P[1:-1] * .5 + (P[:-2] + P[2:]) * .25
        R = Q.copy()
        R[:, 1:-1] = Q[:, 1:-1] * .5 + (Q[:, :-2] + Q[:, 2:]) * .25
        P = R
    return P


# =========================================================== geometry
class Part:
    """Collects patches of points into one mesh, with materials, tiling UVs and shape keys."""

    def __init__(self):
        self.V, self.F, self.M, self.UV, self.N, self.keys, self.n = [], [], [], [], [], {}, 0
        self.lines = {}
        self.lay, self.patch, self.weight, self.shade, self.lift = [], [], [], {}, {}     # flat layout for the occlusion map

    def add(self, V, F, UV, mat, N=None, morph=None, lay=None, share=None, weight=1.0, shade=None, lift=None):
        """lay: where each point sits when the patch is laid flat (defaults to UV).
        share: use the area of an earlier patch instead of a new one.
        shade: extra soft darkening for the occlusion map, a function of the laid-flat position.
        lift: for outside skin that meets a neighbour edge to edge: (border to fill from further in, least value)."""
        V = np.asarray(V, float).reshape(-1, 3)
        base = self.n
        self.lay.append(np.asarray(UV if lay is None else lay, float).reshape(-1, 2))
        if share is None:
            share = len(self.weight)
            self.weight.append(weight)
        self.last = share
        if shade:
            self.shade[share] = shade
        if lift:
            self.lift[share] = lift
        self.patch.append(np.full(len(V), share))
        self.V.append(V)
        self.UV.append(np.asarray(UV, float).reshape(-1, 2))
        self.N.append(np.full_like(V, np.nan) if N is None else np.asarray(N, float).reshape(-1, 3))
        self.F += [tuple(int(i) + base for i in f) for f in F]
        self.M += [mat] * len(F)
        for k in list(dict.fromkeys([*self.keys, *(morph or {})])):
            self.keys.setdefault(k, [])
            while sum(len(a) for a in self.keys[k]) < base:
                self.keys[k].append(np.concatenate(self.V)[sum(len(a) for a in self.keys[k]):base])
            self.keys[k].append(np.asarray(morph[k], float).reshape(-1, 3) if morph and k in morph else V)
        self.n += len(V)

    def grid(self, P, uv, mat, N=None, morph=None, flip=False, wrap=False, **kw):
        nu, nv = P.shape[:2]
        i, j = np.meshgrid(np.arange(nu - 1), np.arange(nv if wrap else nv - 1), indexing="ij")
        j2 = (j + 1) % nv
        q = np.stack([i * nv + j, (i + 1) * nv + j, (i + 1) * nv + j2, i * nv + j2], -1).reshape(-1, 4)
        # always split along the same diagonal, so the two faces of a thin sheet can never cross
        q = np.stack([q[:, [0, 1, 2]], q[:, [0, 2, 3]]], 1).reshape(-1, 3)
        if flip:
            q = q[:, ::-1]
        self.add(P, q, uv, mat, N, morph, **kw)

    def poly(self, P, uv, mat, n, **kw):
        """One flat face; turned round if needed so it faces n."""
        P = np.asarray(P, float)
        nn = np.zeros(3)
        for a, b in zip(P, np.roll(P, -1, 0)):
            nn += np.cross(a, b)
        idx = list(range(len(P)))
        if np.dot(nn, n) < 0:
            idx = idx[::-1]
        self.add(P, [idx], uv, mat, np.tile(np.asarray(n, float), (len(P), 1)), **kw)

    def turned(self, R, t=(0, 0, 0)):
        self.V = [v @ R.T + np.asarray(t) for v in self.V]
        self.N = [n @ R.T for n in self.N]
        self.keys = {k: [v @ R.T + np.asarray(t) for v in a] for k, a in self.keys.items()}
        return self


def quarter(r, n=3):
    """Points of a rounded edge: (inset, height below the top, outward weight, up weight)."""
    a = np.linspace(0, math.pi / 2, n + 1)
    return r * (1 - np.cos(a)), r * (1 - np.sin(a)), np.cos(a), np.sin(a)


def wall_part():
    """The front wall: outside at y = 0 facing -Y, hinge at z = 0, mitred ends."""
    p = Part()
    W, t, H, r, e = S.BOX_W, S.BOARD, S.WALL_TOP - S.HINGE_Z, S.CORNER_R, S.EDGE_R
    ins, drop, ho, up = quarter(e)
    bi, bd, bo, bu = quarter(S.FOOT_R)
    a = np.linspace(0, math.pi / 4, 4)
    lev = [(bi[i], bd[i], bo[i], -bu[i]) for i in range(3, -1, -1)] + [(ins[i], H - drop[i], ho[i], up[i]) for i in range(4)]
    rows, nor, uvs = [], [], []
    for d, z, wo, wu in lev:
        q = r - d
        pts = [(-(W / 2 - r) - q * math.sin(b), r - q * math.cos(b), -math.sin(b), -math.cos(b)) for b in a[::-1]] \
            + [((W / 2 - r) + q * math.sin(b), r - q * math.cos(b), math.sin(b), -math.cos(b)) for b in a]
        rows.append([(x, y, z) for x, y, _, _ in pts])
        nor.append([(nx * wo, ny * wo, wu) for _, _, nx, ny in pts])
        uvs.append([(np.sign(x) * (W / 2 - r + r * abs(b)) if abs(x) > W / 2 - r else x, z)
                    for (x, _, _, _), b in zip(pts, list(-a[::-1]) + list(a))])
    rows, nor = np.array(rows), np.array(nor)
    nor[:3] = nor[3]                    # the tiny lip at the seam is shaded as part of the wall: it is smaller than a pixel
    p.grid(rows, np.array(uvs), "paper", nor, flip=True, weight=.50, lift=(.02, 0))
    ei, ed, eo, eu = quarter(e * .6, 2)
    ilev = [(0, 0, 1, 0)] + [(ei[i], H - ed[i], eo[i], eu[i]) for i in range(3)]
    inn = np.array([[(s * (W / 2 - (t - d)), t - d, z) for s in (-1, 1)] for d, z, _, _ in ilev])
    inrm = np.array([[(0, wo, wu) for s in (-1, 1)] for _, _, wo, wu in ilev])
    p.grid(inn[1:], inn[1:][..., [0, 2]], "paper", inrm[1:], weight=.30)
    lining(p, W / 2 - t, H - ed[0], t)
    p.poly(np.concatenate([rows[-1], inn[-1][::-1]]), np.concatenate([rows[-1], inn[-1][::-1]])[:, :2], "paper", (0, 0, 1))
    p.poly(np.concatenate([rows[0], inn[0][::-1]]), np.concatenate([rows[0], inn[0][::-1]])[:, :2], "paper", (0, 0, -1))
    for s, c in ((-1, 0), (1, -1)):
        deep = rows[:, c] + unit([-s, 1, 0]) * .0030
        wrap = np.stack([rows[:, c], deep])
        p.grid(wrap, wrap[..., 1:], "paper", np.tile(unit([s, 1, 0]), (2, len(deep), 1)), flip=s < 0, weight=.3)
        edge = np.concatenate([deep, inn[::-1, (0 if s < 0 else 1)]])
        p.poly(edge, edge[:, 1:], "board", unit([s, 1, 0]))
    return p


def rounded_top(x, z, r, d=0.0, n=4):
    """Outline of a panel from its lower left, over two rounded top corners, to its lower right, grown by d."""
    a = np.linspace(0, math.pi / 2, n + 1)
    l = [(-(x - r) - (r + d) * math.cos(b), z - r + (r + d) * math.sin(b)) for b in a]
    return np.array([(-x - d, 0)] + l + [(-q[0], q[1]) for q in l[::-1]] + [(x + d, 0)])


def lining(p, xw, zw, t):
    """Inside of a wall: outside paper turned in round the edge, and a lining glued over it with a pressed fold line."""
    lt, r, x1, z1 = S.LINER_T, S.LINER_R, xw - S.TURN_IN, zw + .002 - S.TURN_IN
    zs, g = S.SCORE_Z, .0011
    a = np.linspace(0, math.pi / 2, 5)
    rows = [(0, 0, 0), (zs - .0030, 0, 0), (zs - .0014, .4, -.55), (zs, 1, 0), (zs + .0014, .4, .55), (zs + .0030, 0, 0), (.30, 0, 0)] \
        + [(z1 - r + r * math.sin(b), 0, 0) for b in a]
    P, N = [], []
    for z, deep, tip in rows:
        w = x1 - r + r * math.sqrt(max(0, 1 - max(0, (z - (z1 - r)) / r) ** 2))
        P.append([(k * w, t + lt - g * deep, z) for k in (-1, -.5, 0, .5, 1)])
        N.append([unit([0, 1, tip])] * 5)
    P = np.array(P)
    fold = lambda x, z: (.84 + .16 * ease(z / .06)) * (1 - .22 * np.exp(-((z - zs) / .0030) ** 2))
    p.grid(P, P[..., [0, 2]], "paper_in", np.array(N), weight=.42, shade=fold)
    o = [rounded_top(x1, z1, r, d) for d in (0, .010)]
    per = np.r_[0, np.cumsum(np.linalg.norm(np.diff(o[0], axis=0), axis=1))]
    nrm = unit(np.r_[[(-1, 0)], o[1][1:-1] - o[0][1:-1], [(1, 0)]])
    at = lambda q, y: np.stack([q[:, 0], np.full(len(q), y), q[:, 1]], 1)
    cut = np.stack([at(o[0], t + lt), at(o[0], t)])
    flat = lambda k: np.stack([per, np.full(len(per), k)], 1)
    p.grid(cut, np.stack([flat(0), flat(lt)]), "paper_in", np.stack([unit(np.stack([nrm[:, 0], np.full(len(per), .5), nrm[:, 1]], 1))] * 2), weight=1)
    # soft shade where the lining steps down to the paper, then the rest of the turned-in paper
    up = np.tile((0, 1.0, 0), (2, len(per), 1))
    p.grid(np.stack([at(o[0], t), at(o[1], t)]), np.stack([o[0], o[1]]), "paper", up, lay=np.stack([flat(0), flat(.010)]), weight=1,
           shade=lambda s, d: .62 + .38 * ease(d / .0095))
    out = o[1].copy()
    m = len(out) // 2
    c = 3                                        # the point half way round each corner goes to the corner itself
    out[:c + 1, 0], out[-c - 1:, 0] = -xw, xw
    out[c:-c, 1] = zw
    p.grid(np.stack([at(o[1], t), at(out, t)]), np.stack([o[1], out]), "paper", up, weight=.3)


def flap(p, x0, sgn, zlo, zhi, cut_lo, cut_hi, y=0.0):
    """Paper turned round a corner: a thin layer with a crisp cut edge and slanted ends. Faces -Y."""
    w, t = S.FLAP_W, S.FLAP_T
    zz = [(zlo, 0, 1), (zlo + t * .6, 1, 0), (zhi - t * .6, 1, 0), (zhi, 0, 1)]
    P, N, U = [], [], []
    for iz, (z, on, end) in enumerate(zz):
        row, nr = [], []
        for d, h, nx in ((0, 0, 0), (.014, 1, 0), (w - t * .7, 1, 0), (w, 0, 1)):
            low = iz < 2
            slant = (cut_lo if low else cut_hi) * ease((d - .012) / (w - .012)) * (1 if low else -1)
            row.append((x0 - sgn * d, y - t * h * on, z + slant))
            nr.append(unit([-sgn * nx * .8, -1, (-.8 if low else .8) * end]))
        P.append(row)
        N.append(nr)
    P = np.array(P)
    p.grid(P, P[..., [0, 2]], "paper", np.array(N), flip=sgn < 0, weight=.4)


def ring(half, r, z, k=4):
    a = np.linspace(0, math.pi / 2, k + 1)
    pts, nrm = [], []
    for c, (sx, sy) in enumerate(((1, -1), (1, 1), (-1, 1), (-1, -1))):
        for b in a:
            t = b + (c - 1) * math.pi / 2
            pts.append((sx * (half - r) + r * math.cos(t), sy * (half - r) + r * math.sin(t), z))
            nrm.append((math.cos(t), math.sin(t), 0))
    return np.array(pts), np.array(nrm)


def lid_part():
    """The lid round its own centre: thick board, wrapped outside, open below."""
    p = Part()
    half, rc, re, sk, t = S.BOX_W / 2 + S.LID_OVER, S.LID_CORNER_R, S.LID_EDGE_R, S.LID_SKIRT, S.LID_BOARD
    top, bot = sk / 2, -sk / 2
    ins, drop, ho, up = quarter(re, 4)
    cut = S.LID_CUT
    lev = [(0, bot + cut, 1, 0)] + [(ins[i], top - drop[i], ho[i], up[i]) for i in range(5)]
    P, N, U = [], [], []
    for d, z, wo, wu in lev:
        q, n = ring(half - d, rc - d, z)
        nn = n * wo
        nn[:, 2] = wu
        # corners of the top fold use the ring's own direction
        per = np.r_[0, np.cumsum(np.linalg.norm(np.diff(ring(half, rc, 0)[0], axis=0), axis=1))]
        P.append(np.concatenate([q, q[:1]]))
        N.append(np.concatenate([nn, nn[:1]]))
        U.append(np.stack([np.r_[per, per[-1] + 2 * (half - rc)], np.full(len(q) + 1, z if d == 0 else top - re + re * math.asin(wu))], 1))
    P, N, U = np.array(P), np.array(N), np.array(U)
    p.grid(P, U, "paper", N, flip=True, weight=.55)
    p.poly(P[-1][:-1], P[-1][:-1, :2], "paper", (0, 0, 1), weight=.60)
    ih = half - t
    zin = [bot, bot + .0012, bot + S.TURN_IN, bot + S.TURN_IN + .0004, top - t]
    inner = [ring(ih - k, .0012, z)[0] for k, z in zip((.0010, 0, 0, .0008, .0008), zin)]
    inn = [ring(1, .1, 0)[1]] * 5
    i3 = np.array([np.concatenate([q, q[:1]]) for q in inner])
    n3 = np.array([np.concatenate([-n, -n[:1]]) for n in inn])
    # board edge: the strip seen when the lid is off, and as the dark-light line under the lid
    low = ring(half - S.LID_CUT_IN, rc - S.LID_CUT_IN, bot)[0]
    low = np.concatenate([low, low[:1]])
    c2 = np.stack([low, P[0]])
    p.grid(c2, np.stack([U[0], U[0] + (0, cut)]), "board", np.stack([unit(N[0] + (0, 0, -S.LID_CUT_IN / cut))] * 2), flip=True, weight=.4)
    b2 = np.stack([low, i3[0]])
    p.grid(b2, b2[..., :2], "board", np.tile((0, 0, -1.0), (2, b2.shape[1], 1)),
           lay=np.stack([np.broadcast_to(U[0][:, 0], b2.shape[:2]), np.array([[0.], [t]]) * np.ones(b2.shape[:2])], -1), weight=.3)
    u3 = np.stack([np.broadcast_to(U[0][:, 0], (5, U.shape[1])), i3[..., 2]], -1)
    p.grid(i3[:3], u3[:3], "paper", n3[:3], weight=.25)
    p.grid(i3[3:], u3[3:], "paper_in", n3[3:], weight=.25)
    p.grid(i3[2:4], u3[2:4], "paper_in", np.tile((0, 0, -1.0), (2, i3.shape[1], 1)), share=p.last)
    p.poly(inner[4], inner[4][:, :2], "paper_in", (0, 0, -1), weight=.20)
    # paper folded round the corners shows on the two sides
    for s in (-1, 1):
        f = Part()
        for c in (-1, 1):
            flap(f, c * (half - rc), c, bot + cut + .0002, top - re - .0002, .0, .016)
        f.turned(rot("z", s * math.pi / 2), (s * half, 0, 0))
        at = np.cumsum([0] + [len(v) for v in f.V])
        for k, (v, n, u) in enumerate(zip(f.V, f.N, f.UV)):
            p.add(v, [[i - at[k] for i in q] for q in f.F if at[k] <= q[0] < at[k + 1]], u, "paper", n, weight=.4)
    return p


def path2(corners, radii, seg):
    """A line through corners with rounded turns. Returns points, normals (left of travel), distance."""
    c = [np.array(q, float) for q in corners]
    out = [c[0]]
    for i in range(1, len(c) - 1):
        a, b = unit(c[i - 1] - c[i]), unit(c[i + 1] - c[i])
        r, n = radii[i - 1]
        ang = math.acos(np.clip(np.dot(a, b), -1, 1))
        d = r / math.tan(ang / 2)
        mid = c[i] + unit(a + b) * (r / math.sin(ang / 2))
        p0, p1 = c[i] + a * d - mid, c[i] + b * d - mid
        sw = math.acos(np.clip(np.dot(unit(p0), unit(p1)), -1, 1))
        for k in range(n + 1):
            f = k / n
            out.append(mid + (p0 * math.sin((1 - f) * sw) + p1 * math.sin(f * sw)) / math.sin(sw))
    out.append(c[-1])
    pts = [out[0]]
    for a, b in zip(out[:-1], out[1:]):
        n = max(1, int(np.linalg.norm(b - a) / seg + .5))
        pts += [a + (b - a) * (k / n) for k in range(1, n + 1)]
    pts = np.array(pts)
    d = np.zeros_like(pts)
    d[1:-1] = unit(pts[1:-1] - pts[:-2]) + unit(pts[2:] - pts[1:-1])
    d[0], d[-1] = pts[1] - pts[0], pts[-1] - pts[-2]
    d = unit(d)
    return pts, np.stack([-d[:, 1], d[:, 0]], 1), np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]


RV = np.array([-1, -1, -.965, -.915, -.74, -.5, -.25, 0, .25, .5, .74, .915, .965, 1, 1])
RH = np.array([-.0006, S.RIB_EDGE * .7, S.RIB_EDGE, S.RIB_EDGE * .86] + [np.nan] * 7 +
              [S.RIB_EDGE * .86, S.RIB_EDGE, S.RIB_EDGE * .7, -.0006])


def flat_ribbon(p, pts, nrm, dist, place, centre=None, over=None, seed=1, fine=False, pull=(), tied=None, foot=False):
    """Ribbon lying on a surface: edge bead, slight crown, pull lines where it turns over an edge, gathers near the knot.

    pull: distances where the ribbon is drawn tight. tied: distance where the string goes round it. foot: it starts thin, at the floor.
    """
    g = np.random.default_rng(seed)
    v, rh = RV, RH
    if fine:
        v = np.r_[RV[:4], np.linspace(-.80, .80, 13), RV[-4:]]
        rh = np.r_[RH[:4], [np.nan] * 13, RH[-4:]]
    crown = S.RIB_EDGE * .86 + S.RIB_CROWN * np.sqrt(np.maximum(0, 1 - (v / .94) ** 2))
    H = np.where(np.isnan(rh), crown, rh)[None].repeat(len(pts), 0)
    s = dist[:, None]
    ph = g.uniform(0, TAU, 8)
    calm = np.clip(1 - np.abs(v) ** 4, 0, 1)
    H += calm * .00060 * (np.sin(s * 25 + v * 2.1 + ph[0]) + .7 * np.sin(s * 53 - v * 3.3 + ph[1]) + .5 * np.sin(v * 7 + s * 9 + ph[2]))
    for i, q in enumerate(pull):                # soft lengthwise folds that fade away from the edge
        near = np.exp(-(np.abs(s - q) / .075) ** 1.4)
        H += calm * near * (.00105 * np.sin(v * 5.2 + ph[4 + i] + s * 6) + .00055 * np.sin(v * 10.5 + ph[5 + i] - s * 11))
    wide = np.full(len(pts), S.RIB_W / 2) * (1 + .006 * np.sin(dist * 17 + ph[3]))
    if centre is not None:
        away = np.abs(dist - centre)
        near = ease(1 - (away - .02) / .19)
        wide *= 1 - .34 * near ** 1.5
        run = v + .05 * np.sin(s * 23 + seed)
        fold = 1 - np.abs(np.sin(math.pi * (1.55 * run + .09 * math.sin(seed)))) ** .8 + .45 * (1 - np.abs(np.sin(math.pi * (2.45 * run + .3 + seed))))
        H += near[:, None] ** 1.1 * np.clip(1 - np.abs(v) ** 6, 0, 1) * .0075 * fold
    H = np.where(np.abs(v) < .9, np.maximum(H, S.RIB_EDGE * .8), H)
    if tied is not None:
        grip = np.exp(-((dist - tied) / .010) ** 2)
        wide *= 1 - .045 * grip
        H = H * (1 - .22 * grip[:, None])
        away = np.exp(-(np.abs(dist - tied) / .030) ** 1.5)[:, None] * (1 - grip[:, None])
        H += calm * away * .0011 * np.cos(v * 9 + .6)
    if foot:                                    # drawn thin where it goes under the box
        k = .35 + .65 * ease(dist / .016)[:, None]
        H = np.where(H > 0, np.minimum(H, .0006 + (H - .0006) * k), H)
        H[0] = np.where(H[0] > 0, np.minimum(H[0], .0006), H[0])
    if over is not None:
        H += over[:, None]
    P = pts[:, None] + nrm[:, None] * H[..., None]
    P3 = place(P[..., 0], P[..., 1], wide[:, None] * v[None])
    uv = np.stack([np.broadcast_to(wide[:, None] * v[None], H.shape), np.broadcast_to(s, H.shape)], -1)
    p.grid(P3, uv, "ribbon", weight=1.0, lay=np.stack([np.broadcast_to(v * S.RIB_W / 2, H.shape), uv[..., 1]], -1))


def with_rows(pts, nrm, d, at):
    """Extra rows on the straight parts of a path."""
    at = np.setdiff1d(np.round(at, 5), np.round(d, 5))
    k = np.sort(np.r_[d, at])
    f = lambda a: np.stack([np.interp(k, d, a[:, i]) for i in range(2)], 1)
    return f(pts), unit(f(nrm)), k


def wall_ribbon(seed):
    p = Part()
    t, H = S.BOARD, S.WALL_TOP - S.HINGE_Z
    # travel: up the outside, over the top edge, down inside
    pts, nrm, d = path2([(0, 0), (0, H), (t, H), (t, H - S.RIB_TUCK)], [(S.EDGE_R, 4), (.0022, 3)], .060)
    pts, nrm, d = with_rows(pts, nrm, d, [.004, .009, .016, .030])
    flat_ribbon(p, pts, nrm, d, lambda y, z, x: np.stack([-x, y, z], -1), seed=seed, pull=(0,), foot=True)
    return p


def lid_ribbon():
    p = Part()
    half, sk, t = S.BOX_W / 2 + S.LID_OVER, S.LID_SKIRT, S.LID_BOARD
    top, bot, ih = sk / 2, -sk / 2, half - t
    c = [(-ih, bot + .022), (-ih, bot), (-half, bot), (-half, top), (half, top), (half, bot), (ih, bot), (ih, bot + .022)]
    r = [(.0012, 2), (.0030, 3), (S.LID_EDGE_R, 5), (S.LID_EDGE_R, 5), (.0030, 3), (.0012, 2)]
    pts, nrm, d = path2(c, r, .0165)
    mid = d[-1] / 2
    side = np.abs(pts[:, 0]) > half - 1e-6                      # the straight run down each side
    flat = (pts[:, 1] > top - 1e-6) & (np.abs(d - mid) > .215) & (np.abs(d - mid) < half - .035)
    keep = np.ones(len(d), bool)
    for run, step in ((flat, 3), (side, 2)):
        at = np.flatnonzero(run)
        keep[at[np.arange(len(at)) % step != step // 2]] = False
    keep[np.flatnonzero(side)[[0, -1]]] = True
    pts, nrm, d = pts[keep], nrm[keep], d[keep]
    fold = S.RIB_EDGE + S.RIB_CROWN
    edge = (mid - half, mid + half)
    lift = lambda d: (fold + .0012) * ease((.105 - np.abs(d - mid)) / .05)
    flat_ribbon(p, pts, nrm, d, lambda a, z, w: np.stack([a, w, z], -1), centre=mid, seed=3, fine=True, pull=edge)
    z = S.TAG_PIVOT[1] - (S.BOX_H - S.LID_SKIRT / 2)            # the string goes round the front drop here
    tied = np.interp(z, *zip(*sorted((q[1], k) for q, k in zip(pts, d) if q[0] < -half + 1e-6)))
    pts, nrm, d = with_rows(pts, nrm, d, tied + np.array([-.026, -.016, -.008, 0, .008, .016, .026]))
    flat_ribbon(p, pts, nrm, d, lambda a, z, w: np.stack([-w, a, z], -1), centre=mid, over=lift(d), seed=4, fine=True, pull=edge, tied=tied)
    return p


def solid_ribbon(p, P, U, V, thick, morph=None, end_caps=True, lay=None):
    """Gives a sheet of points real thickness: two faces and a cut edge."""
    def offset(Q):
        du = np.gradient(Q, axis=0)
        dv = np.gradient(Q, axis=1)
        n = unit(np.cross(du, dv))
        return Q + n * thick / 2, Q - n * thick / 2
    A, B = offset(P)
    MM = {k: offset(m) for k, m in (morph or {}).items()}
    uv = np.stack([V, U], -1)
    ids = []
    for side, Q in enumerate((A, B)):
        p.grid(Q, uv, "ribbon", morph={k: m[side] for k, m in MM.items()} or None, flip=bool(side), weight=(1.0, .8)[side], lay=lay)
        ids.append(p.last)
    edges = [((slice(None), 0), True), ((slice(None), -1), False)]
    if end_caps:
        edges += [((-1, slice(None)), True), ((0, slice(None)), False)]
    for sl, fl in edges:
        m = {k: np.stack([m[0][sl], m[1][sl]], 1) for k, m in MM.items()}
        p.grid(np.stack([A[sl], B[sl]], 1), np.stack([uv[sl], uv[sl]], 1), "ribbon", morph=m or None, flip=fl, share=ids[0],
               lay=None if lay is None else np.stack([lay[sl], lay[sl]], 1))


def crease(P, away, V, n, phase, deep, reach):
    """Soft pull lines fanning out of a gathered end. away: distance from that end along the ribbon."""
    nrm = unit(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)))
    a = ease(away / .05) * ease(1 - away / reach) ** 1.2
    x = (V - .5) * 2
    line = 1 - 2 * np.abs(np.sin(math.pi * (x * n / 2 + phase + .25 * away / reach * np.sin(phase * 9)))) ** .6
    return P + nrm * (deep * a * line * (1 - np.abs(x) ** 8))[..., None]


def undulate(P, s, V, L, deep, seed):
    """Slow, uneven rise and fall along the free part of a ribbon, stronger at its edges."""
    nrm = unit(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)))
    g = np.random.default_rng(seed)
    x = (V - .5) * 2
    h = 0
    for k, amp in ((9, 1.0), (15, .8), (24, .55), (37, .30)):
        f, c, b = g.uniform(0, TAU), g.uniform(-1.6, 1.6), g.uniform(-.8, .8)
        h = h + amp * np.sin(s * k * g.uniform(.85, 1.15) + f + c * x) * (.35 + .65 * np.abs(x + b * .5) ** 1.5)
    return P + nrm * (deep * h * ease(s / .09))[..., None]


def tail_shapes(o, out, fresh):
    keep = {k: v for k, v in o.items() if k not in ("grid", "cut", "cut_depth", "curl")}
    return [curl(ironed(soften(q)), *o["curl"]) - (0, 0, S.KNOT_Z) for q in cached(out, o["name"], lambda: sim_tail(o), keep, fresh)]


def loops_part(out, fresh):
    p = Part()
    loose = height_of([tail_shapes(o, out, fresh)[1] for o in S.TAILS])
    for o in S.LOOPS:
        rest, free = cached(out, o["name"], lambda: sim_loop(o, loose), {**{k: v for k, v in o.items() if k != "grid"}, "under": S.TAILS}, fresh)
        nu, nv = o["grid"]
        L = o["L"]
        rest, free = (soften(to_bow(q, o)) for q in (rest, free))

        def shape(q, U, V):
            q = sample(q, U, V)
            q = crease(crease(q, U * L, V, o["pleats"] * .8, o["ph0"], S.CREASE, .27), (1 - U) * L, V, o["pleats"] * .8, o["ph1"], S.CREASE, .30)
            return undulate(q, L / 2 - np.abs(U - .5) * L, V, L, S.WAVE, o["seed"])
        s = spread(lambda u: [shape(rest, *np.meshgrid(u, np.linspace(0, 1, 9), indexing="ij"))], nu)
        U, V = np.meshgrid(s, np.linspace(0, 1, nv), indexing="ij")
        A, B = shape(rest, U, V), shape(free, U, V)
        p.lines[o["name"]] = A
        if o["side"] < 0:
            A, B, V = A[:, ::-1], B[:, ::-1], V
        solid_ribbon(p, A, U * o["L"], (V - .5) * o["W"], S.RIB_T, {"release": B}, end_caps=False)
    K, th, v = knot_shape()
    A = K @ rot("z", .10).T @ rot("y", .07).T
    A[..., 1] -= .003
    # let go: the wrap swells into a slack ring, wider at the front, its folds opening
    puff = 1 + .25 * np.clip(-A[..., 1:2] / S.KNOT_R, 0, 1)
    B = A * np.array([1.30, 1.55, 1.45]) * puff + np.array([0, -.010, .0165])
    p.grid(A, np.stack([v * S.RIB_W / 2 * np.ones_like(th), th * S.KNOT_R * np.ones_like(v)], -1), "ribbon", morph={"release": B}, weight=1.2)
    p.knot = len(p.weight) - 1
    return p


def tail_part(o, out, fresh):
    p = Part()
    rest, free = tail_shapes(o, out, fresh)
    nu, nv = o["grid"]

    def shape(q, U, V):
        q = crease(sample(q, U, V), U * o["L"], V, 2.2, .2 + o["seed"] * .13, S.CREASE, .36)
        return undulate(q, U * o["L"], V, o["L"], S.WAVE * .55, o["seed"])
    s, v = spread(lambda u: [shape(rest, *np.meshgrid(u, np.linspace(0, 1, 7), indexing="ij"))], nu, .55), np.linspace(0, 1, nv)
    U, V = np.meshgrid(s, v, indexing="ij")
    x = np.abs(V - .5) * 2
    short = o["cut_depth"] / o["L"] * ((1 - x) if o["cut"] == "v" else V)
    lay = np.stack([(V - .5) * o["W"], U * o["L"]], -1)
    U = U - short * np.clip((U - .55) / .45, 0, 1) ** 2
    A, B = shape(rest, U, V), shape(free, U, V)
    p.lines[o["name"]] = A
    lat = np.array([1.0, 0, 0]) if abs(o["heading"]) < .7 else np.array([math.cos(o["heading"]), math.sin(o["heading"]), 0])
    away = ease((U * o["L"] - .05) / (o["L"] - .05)) * .028
    C = A + lat * away[..., None]
    solid_ribbon(p, A, U * o["L"], (V - .5) * o["W"], S.RIB_T, {"sway": C, "release": B}, lay=lay)
    return p


# =========================================================== tag and string
def cord(p, pts, r, sides=7, lobes=.16, twist=900, mat="string", lay_w=1.0, ref=(0, 1.0, .01)):
    """Two-ply string along a line."""
    pts = np.asarray(pts, float)
    t = unit(np.gradient(pts, axis=0))
    ref = np.array(ref)
    a = unit(np.cross(t, ref))
    b = np.cross(t, a)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    f = np.linspace(0, TAU, sides + 1)[None]
    rr = r * (1 + lobes * np.cos(2 * f + d[:, None] * twist))
    P = pts[:, None] + (a[:, None] * np.cos(f)[..., None] + b[:, None] * np.sin(f)[..., None]) * rr[..., None]
    uv = np.stack([np.broadcast_to(f * r, rr.shape), np.broadcast_to(d[:, None], rr.shape)], -1)
    p.grid(P, uv, mat, weight=lay_w, flip=True)


def curve(ctrl, n):
    """Smooth line through points."""
    c = np.asarray(ctrl, float)
    c = np.concatenate([[2 * c[0] - c[1]], c, [2 * c[-1] - c[-2]]])
    out = []
    m = len(c) - 3
    for i in range(m):
        for t in np.linspace(0, 1, 13)[:-1]:
            a, b, d, e = c[i:i + 4]
            out.append(.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t ** 3))
    out.append(c[-2])
    return even(np.array(out), n)[0]


def tag_place(cx, cz, out=0.0):
    """Card space (from its top left corner, right and down) to tag space, tilted about the eyelet."""
    ex, ez = S.TAG_EYE
    q = math.radians(-S.TAG_TILT)
    dx, dz = np.asarray(cx) - ex, np.asarray(cz) - ez
    x = dx * math.cos(q) - dz * math.sin(q)
    down = dx * math.sin(q) + dz * math.cos(q)
    y = -S.TAG_T / 2 + .0008 - .012 * (dz + ez) - np.asarray(out)
    return np.stack([x + 0 * down, y + 0 * down, -S.TAG_DROP - down], -1)


def tag_parts():
    from mathutils.geometry import tessellate_polygon
    from mathutils import Vector
    card, string = Part(), Part()
    W, H, T, R = S.TAG_W, S.TAG_H, S.TAG_T, S.TAG_R
    a = np.linspace(0, math.pi / 2, 7)

    def outline(d):
        r = R - d
        q = []
        for i, (cx, cz) in enumerate(((R, R), (W - R, R), (W - R, H - R), (R, H - R))):
            for b in a:
                k = b + math.pi + i * math.pi / 2
                q.append((cx + r * math.cos(k), cz + r * math.sin(k)))
        return np.array(q)
    ex, ez = S.TAG_EYE
    k = np.linspace(0, TAU, 25)[:-1]
    hole = np.stack([ex + S.TAG_EYE_R * np.cos(k), ez + S.TAG_EYE_R * np.sin(k)], 1)
    b = .0007
    for side, mat in ((1, "tag_card"), (-1, "tag_edge")):
        q = outline(b)
        both = np.concatenate([q, hole])
        tri = tessellate_polygon([[Vector((*c, 0)) for c in q], [Vector((*c, 0)) for c in hole]])
        V = tag_place(both[:, 0], both[:, 1], side * T / 2)
        F = []
        want = tag_place(0, 0, 1) - tag_place(0, 0, 0)
        for t in tri:
            n = np.cross(V[t[1]] - V[t[0]], V[t[2]] - V[t[0]])
            F.append(t if np.dot(n, want) * side > 0 else t[::-1])
        card.add(V, F, np.stack([both[:, 0] / W, 1 - both[:, 1] / H], 1), mat, lay=both, weight=.75)
    prof = [(b, T / 2), (b * .3, T / 2 - b * .3), (0, T / 2 - b), (0, -T / 2 + b), (b * .3, -T / 2 + b * .3), (b, -T / 2)]
    E = np.stack([tag_place(*np.concatenate([outline(d), outline(d)[:1]]).T, o) for d, o in prof])
    per = np.r_[0, np.cumsum(np.linalg.norm(np.diff(E[2], axis=0), axis=1))]
    card.grid(E, np.stack([np.broadcast_to(per, E.shape[:2]), np.array([o for _, o in prof])[:, None] * np.ones(E.shape[:2])], -1),
              "tag_edge", flip=True, weight=.5)
    # eyelet: a flat metal ring pressed over the hole on both faces
    rr, rb = S.TAG_EYE_R + .0018, .0030
    ph = np.linspace(0, TAU, 25)
    ring_ = [(rr + rb * math.cos(q), T / 2 - .0002 + rb * .36 * math.sin(q) ** .6) for q in np.linspace(0, math.pi, 7)] \
        + [(rr + rb * math.cos(q), -T / 2 + .0002 - rb * .36 * abs(math.sin(q)) ** .6) for q in np.linspace(math.pi, TAU, 7)]
    G = np.stack([tag_place(ex + r * np.cos(ph), ez + r * np.sin(ph), o) for r, o in ring_])
    dd = np.r_[0, np.cumsum([math.dist(ring_[i], ring_[i + 1]) for i in range(len(ring_) - 1)])]
    card.grid(G, np.stack([dd[:, None] * np.ones(G.shape[:2]), np.broadcast_to(ph * rr, G.shape[:2])], -1), "board", weight=1.2)

    r = S.STRING_R
    eye = tag_place(ex, ez)
    up = np.array([0, 0, S.TAG_EYE_R - r * .9])
    f, bk = np.array([0, -T / 2 - r * 1.5, 0]), np.array([0, T / 2 + r * .5, 0])
    cord(string, curve([(-.0012, -.0012, .001), (-.0045, -.0040, -.018), eye * .75 + f + (-.003, .0, 0), eye + f + up + (-.0005, 0, .004),
                        eye + up + (0, 0, 0), eye + bk * .9 + up + (.0005, 0, .003)], 30), r)
    cord(string, curve([(.0012, -.0006, .001), (.0060, -.0022, -.016), eye * .72 + (.0052, .0004, 0), eye + bk + up + (.0008, 0, .004)], 20), r)
    # the little knot, and its two cut ends
    h = np.linspace(0, 2.6 * TAU, 44)
    blob = np.stack([.0042 * np.cos(h), -.0022 + .0030 * np.sin(h), -.0035 + .0070 * h / h[-1] + .0006 * np.sin(h * 1.5)], 1)
    cord(string, blob, r * 1.02)
    cord(string, curve([(-.002, -.002, .001), (-.011, -.0065, .006), (-.021, -.0058, .000), (-.027, -.0035, -.010)], 14), r)
    cord(string, curve([(.002, -.002, .002), (.010, -.0075, .008), (.021, -.0066, .006), (.028, -.0040, -.002)], 14), r)
    return card, string


def string_band(p, half, lid_mid):
    """The turn of string round the ribbon that the tag hangs from (fixed to the lid)."""
    z = S.TAG_PIVOT[1] - lid_mid
    w = S.RIB_W / 2
    w *= 1 - .045                                # the ribbon is drawn in where it is tied
    x = np.linspace(-w * .985, w * .985, 30)
    h = .78 * (S.RIB_EDGE * .86 + S.RIB_CROWN * np.sqrt(np.maximum(0, 1 - (x / w / .94) ** 2))) + S.STRING_R * .75
    r = S.STRING_R
    over = [(a, b) for a, b in zip(x, h)]
    left = [(-w + .0050, .0002), (-w + .0010, .0003), (-w - r * .75, .0009)]            # round the edge and under
    line = np.array(left + over + [(-a, b) for a, b in left[::-1]])
    q = np.stack([line[:, 0], -half - line[:, 1], z + .0010 * np.sin(line[:, 0] * 38)], 1)
    cord(p, curve(q, 60), r, ref=(0, .01, 1.0))


# =========================================================== Blender side
MATS = ["paper", "paper_in", "board", "ribbon", "tag_card", "tag_edge", "string"]


def linear(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]


def fresh_scene():
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.render.threads_mode = "FIXED"
    s.render.threads = 2
    if not s.world:
        s.world = bpy.data.worlds.new("w")
    return s


def material(name):
    import bpy
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True                   # everything has real thickness, so one side is enough and the ribbon never shades itself
    b = m.node_tree.nodes["Principled BSDF"]
    col = dict(paper=S.PAPER, paper_in=S.PAPER_IN, board=S.BOARD_EDGE, ribbon=S.GREEN, tag_card=S.CARD, tag_edge=S.CARD, string=S.STRING)[name]
    b.inputs["Base Color"].default_value = linear(col) + [1]
    b.inputs["Roughness"].default_value = S.FINISH[name][0]
    return m


def to_object(name, part, parent, at=(0, 0, 0)):
    """at: pivot, in the parent's space."""
    import bpy
    o = None
    if part is None:
        o = bpy.data.objects.new(name, None)
    else:
        V, UV, N = np.concatenate(part.V), np.concatenate(part.UV), np.concatenate(part.N)
        me = bpy.data.meshes.new(name)
        me.from_pydata(V.tolist(), [], part.F)
        used = [m for m in MATS if m in part.M]
        for m in used:
            me.materials.append(material(m))
        me.polygons.foreach_set("material_index", [used.index(m) for m in part.M])
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        vi = np.empty(len(me.loops), int)
        me.loops.foreach_get("vertex_index", vi)
        for lay, data in (("UVMap", UV), ("AO", part.uv1)):
            me.uv_layers.new(name=lay).data.foreach_set("uv", data[vi].astype(np.float32).ravel())
        me.uv_layers.active_index = 0
        me.uv_layers[0].active_render = True
        me.update()
        hole = np.isnan(N[:, 0])
        if not hole.all():
            own = np.empty(len(V) * 3)
            me.vertices.foreach_get("normal", own)
            N = np.where(hole[:, None], own.reshape(-1, 3), N)
            me.normals_split_custom_set_from_vertices(unit(N).tolist())
        o = bpy.data.objects.new(name, me)
        if part.keys:
            o.shape_key_add(name="Basis")
            for k, a in part.keys.items():
                a = np.concatenate(a)
                if len(a) < len(V):
                    a = np.concatenate([a, V[len(a):]])
                kb = o.shape_key_add(name=k)
                kb.data.foreach_set("co", a.astype(np.float32).ravel())
                kb.slider_min, kb.slider_max = (-1.0 if k == "sway" else 0.0), 1.0
                kb.value = 0
    o.location = at
    o.parent = parent
    bpy.context.scene.collection.objects.link(o)
    return o


def base_part():
    """The floor of the box inside the four walls, on a paper-covered foot the walls stand on."""
    p = Part()
    hw = S.BOX_W / 2
    # foot: from the floor up to just under the walls, as wide as the box
    ins, drop, ho, up = quarter(S.FOOT_R)
    lev = [(0, 0, 1, 0)] + [(ins[i], S.FOOT_H - drop[i], ho[i], up[i]) for i in range(4)]
    P, N, U = [], [], []
    for d, z, wo, wu in lev:
        q, n = ring(hw - .0002 - d, S.CORNER_R - d, z)
        per = np.r_[0, np.cumsum(np.linalg.norm(np.diff(ring(hw, S.CORNER_R, 0)[0], axis=0), axis=1))]
        P.append(np.concatenate([q, q[:1]]))
        N.append(np.concatenate([n, n[:1]]) * wo + (0, 0, wu))
        U.append(np.stack([np.r_[per, per[-1] + 2 * (hw - S.CORNER_R)], np.full(len(q) + 1, z)], 1))
    P, N, U = np.array(P), np.array(N), np.array(U)
    N[1:] = N[0]
    p.grid(P, U, "paper", N, flip=True, weight=.5, lift=(0, .96))
    h = hw - S.BOARD - .0006
    ledge = np.array([(math.copysign(h, x), math.copysign(h, y), z) for x, y, z in P[-1]])        # where the walls stand
    p.grid(np.stack([P[-1], ledge]), np.stack([P[-1], ledge])[..., :2], "paper", np.tile((0, 0, 1.0), (2, len(ledge), 1)), flip=True, weight=.45,
           lay=np.stack([np.stack([U[0][:, 0], np.full(len(ledge), k)], 1) for k in (0, hw - h)]))
    p.poly(P[0][:-1], P[0][:-1, :2], "paper", (0, 0, -1), weight=.05)
    # the floor board, edged in paper, with its lining
    lt, r = S.LINER_T, S.LINER_R
    top = S.FLOOR_TOP
    side = np.array([[(*c, z) for c in ((-h, -h), (h, -h), (h, h), (-h, h), (-h, -h))] for z in (S.FOOT_H, top)])
    for i in range(4):
        n = [(0, -1, 0), (1, 0, 0), (0, 1, 0), (-1, 0, 0)][i]
        f = np.concatenate([side[0, i:i + 2], side[1, i:i + 2][::-1]])
        p.poly(f, np.stack([[0, 2 * h, 2 * h, 0], [0, 0, top - S.FOOT_H, top - S.FOOT_H]], 1), "paper", n, weight=.3)
    m = .0060
    a, b = ring(h - m, r, top + lt, 4), ring(h - m, r, top, 4)
    lay = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.concatenate([a[0], a[0][:1]]), axis=0), axis=1))]
    wrapd = lambda q: np.concatenate([q, q[:1]])
    rim, inn = np.array([(math.copysign(h, x), math.copysign(h, y), top) for x, y, _ in wrapd(b[0])]), wrapd(b[0])
    p.grid(np.stack([rim, inn]), np.stack([rim, inn])[..., :2], "paper", np.tile((0, 0, 1.0), (2, len(rim), 1)), flip=True, weight=.45,
           lay=np.stack([np.stack([lay, np.full(len(lay), k)], 1) for k in (0, m)]))
    edge = lambda x, y: .84 + .16 * ease((h - m - np.maximum(np.abs(x), np.abs(y))) / .06)
    p.poly(a[0], a[0][:, :2], "paper_in", (0, 0, 1), weight=.42, shade=edge)
    p.grid(np.stack([wrapd(b[0]), wrapd(a[0])]), np.stack([np.stack([lay, np.zeros(len(lay))], 1), np.stack([lay, np.full(len(lay), lt)], 1)]), "paper_in",
           np.stack([unit(wrapd(a[1]) + (0, 0, .5))] * 2), flip=True, weight=.45)
    # the wall ribbon carries on down the foot to the floor
    w = S.RIB_W / 2
    for i in range(4):
        R = rot("z", i * math.pi / 2)
        y = -(hw - .0002)
        zz = [(0, .0006), (S.FOOT_H - .0006, .0006), (S.FOOT_H, .0002)]
        xs = [(-w, -.0001), (-w, .0005), (-w * .96, .0006), (0, .0008), (w * .96, .0006), (w, .0005), (w, -.0001)]
        T = np.array([[(x, y - min(o, k + .0002), z) for x, k in xs] for z, o in zz])
        p.grid(T @ R.T, np.stack([T[..., 0], T[..., 2] - S.HINGE_Z], -1), "ribbon", weight=1, flip=True, lay=T[..., [0, 2]], lift=(0, .90))
    return p


def pack(parts):
    """Lays every patch of every part side by side in one square. Fills part.uv1."""
    rect = []
    for pi, p in enumerate(parts):
        L, pid = np.concatenate(p.lay), np.concatenate(p.patch)
        p.boxes, p.where = [], {}
        p.uv1 = np.zeros_like(L)
        for k, w in enumerate(p.weight):
            sel = pid == k
            q = L[sel]
            lo, hi = q.min(0), q.max(0)
            size = (hi - lo) * w
            turn = size[1] > size[0]
            rect.append([pi, sel, lo, w, turn, size[::-1] if turn else size, k])
    rect.sort(key=lambda r: -r[5][1])
    gap = 4.0 / S.AO_PX
    lo, hi = .02, 2.0

    def shelves(scale):
        x, y, row, spots, left = gap, gap, 0, [], []
        for r in rect:
            w, h = np.maximum(r[5] * scale, 5 / S.AO_PX) + gap
            if w > 1 - gap:
                return None
            for s in left:                                  # use up the ends of earlier rows
                if s[0] + w <= 1 and h <= s[2] + 1e-9:
                    spots.append((s[0], s[1]))
                    s[0] += w
                    break
            else:
                if x + w > 1:
                    left.append([x, y, row])
                    x, y, row = gap, y + row, 0
                spots.append((x, y))
                x, row = x + w, max(row, h)
            if y + row > 1:
                return None
        return spots
    for _ in range(40):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if shelves(mid) else (lo, mid)
    for r, (x, y) in zip(rect, shelves(lo)):
        pi, sel, mn, w, turn, _, k = r
        parts[pi].where[k] = (x, y, mn, w * lo, turn)
        q = (np.concatenate(parts[pi].lay)[sel] - mn) * w * lo
        parts[pi].uv1[sel] = (q[:, ::-1] if turn else q) + (x, y)
        parts[pi].boxes.append((*parts[pi].uv1[sel].min(0), *parts[pi].uv1[sel].max(0)))
    print(f"  occlusion map: {len(rect)} patches, {lo * S.AO_PX:.0f} px per unit")


def bake_ao(groups, path, spp, hidden=(), boxes=(), shades=(), lifts=()):
    """groups: list of (objects to bake, extra objects that may shade them). shades: extra soft darkening, by place on the map."""
    import bpy
    s = bpy.context.scene
    img = bpy.data.images.new("ao", S.AO_PX, S.AO_PX, float_buffer=True, is_data=True)
    img.generated_color = (1, 1, 1, 1)
    m = bpy.data.materials.new("bake")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    out, em, ao, tex = (t.nodes.new(n) for n in ("ShaderNodeOutputMaterial", "ShaderNodeEmission", "ShaderNodeAmbientOcclusion", "ShaderNodeTexImage"))
    ao.inputs["Distance"].default_value = S.AO_REACH
    ao.samples = 8
    t.links.new(ao.outputs["AO"], em.inputs["Color"])
    t.links.new(em.outputs[0], out.inputs[0])
    tex.image = img
    t.nodes.active = tex
    meshes = [o for o in s.objects if o.type == "MESH"]
    keep = {o: [sl.material for sl in o.material_slots] for o in meshes}
    s.cycles.samples = spp
    s.cycles.use_denoising = False
    s.render.bake.margin = 5
    s.render.bake.use_clear = False
    for objs, extra in groups:
        for o in meshes:
            o.hide_render = o not in objs and o not in extra
            o.select_set(o in objs)
        for o in objs:
            for sl in o.material_slots:
                sl.material = m
            o.data.uv_layers.active = o.data.uv_layers["AO"]
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.bake(type="EMIT", use_clear=False, margin=5)
        for o in objs:
            for sl, k in zip(o.material_slots, keep[o]):
                sl.material = k
            o.data.uv_layers.active_index = 0
    for o in meshes:
        o.hide_render = False
    a = np.empty(S.AO_PX * S.AO_PX * 4, np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(S.AO_PX, S.AO_PX, 4)[:, :, 0].copy()
    for x0, y0, x1, y1 in hidden:           # paper wholly under a ribbon: a middle grey, so no dark edge creeps out
        r = a[int(y0 * S.AO_PX):int(math.ceil(y1 * S.AO_PX)), int(x0 * S.AO_PX):int(math.ceil(x1 * S.AO_PX))]
        r[r < .06] = .55
    b = a.copy()
    for x0, y0, x1, y1 in boxes:            # the outermost pixels see round the edge; use their neighbours instead
        x0, y0, x1, y1 = (q * S.AO_PX for q in (x0, y0, x1, y1))
        ix, iy = (2 if x1 - x0 > 9 else 1 if x1 - x0 > 4 else 0), (2 if y1 - y0 > 9 else 1 if y1 - y0 > 4 else 0)
        xs, ys = np.arange(max(0, int(x0) - 2), min(S.AO_PX, int(x1) + 3)), np.arange(max(0, int(y0) - 2), min(S.AO_PX, int(y1) + 3))
        cx, cy = np.clip(xs, int(x0) + ix, max(int(x0) + ix, int(x1) - ix)), np.clip(ys, int(y0) + iy, max(int(y0) + iy, int(y1) - iy))
        b[np.ix_(ys, xs)] = a[np.ix_(cy, cx)]
    for (x0, y0, x1, y1), (_, _, _, scale, _), (rim, least) in lifts:     # an outside edge gets no dark line where the next panel touches it
        x0, y0, x1, y1 = (int(q * S.AO_PX) for q in (x0, y0, x1, y1))
        r = int(math.ceil(rim * scale * S.AO_PX))
        xs, ys = np.arange(max(0, x0 - 2), min(S.AO_PX, x1 + 3)), np.arange(max(0, y0 - 2), min(S.AO_PX, y1 + 3))
        old = b.copy()
        b[np.ix_(ys, xs)] = np.maximum(old[np.ix_(np.clip(ys, y0 + r, max(y0 + r, y1 - r)), np.clip(xs, x0 + r, max(x0 + r, x1 - r)))], least)
    for (x0, y0, x1, y1), (x, y, mn, scale, turn), fn in shades:
        xs = np.arange(max(0, int(x0 * S.AO_PX) - 2), min(S.AO_PX, int(x1 * S.AO_PX) + 3))
        ys = np.arange(max(0, int(y0 * S.AO_PX) - 2), min(S.AO_PX, int(y1 * S.AO_PX) + 3))
        p, q = np.meshgrid(((xs + .5) / S.AO_PX - x) / scale, ((ys + .5) / S.AO_PX - y) / scale)
        if turn:
            p, q = q, p
        b[np.ix_(ys, xs)] *= fn(p + mn[0], q + mn[1])
    a = np.maximum(b, .06)[::-1]
    save_png(path, a)
    return a



def extent(p, k):
    q = p.uv1[np.concatenate(p.patch) == k]
    return (*q.min(0), *q.max(0))


def build_model(out, fresh, spp):
    import bpy
    fresh_scene()
    half = S.BOX_W / 2
    lid_mid = S.BOX_H - S.LID_SKIRT / 2
    lid_half = half + S.LID_OVER
    parts = {"box_base": base_part()}
    turns = dict(front=0, right=math.pi / 2, back=math.pi, left=-math.pi / 2)
    for i, (n, a) in enumerate(turns.items()):
        w = wall_part()
        if n in ("left", "right"):          # the paper is lapped on the sides
            for c in (-1, 1):
                flap(w, c * (half - S.CORNER_R), c, S.EDGE_R + .0002, S.WALL_TOP - S.HINGE_Z - S.EDGE_R - .0002, 0, .010)
        parts["wall_" + n] = w.turned(rot("z", a))
        parts["rib_" + n] = wall_ribbon(20 + i).turned(rot("z", a))
    parts["lid"] = lid_part()
    parts["rib_lid"] = lid_ribbon()
    string_band(parts["rib_lid"], lid_half, lid_mid)
    parts["bow_loops"] = loops_part(out, fresh)
    for o in S.TAILS:
        parts[o["name"]] = tail_part(o, out, fresh)
    parts["tag_card"], parts["tag_string"] = tag_parts()
    papers = [parts["lid"]] + [parts["wall_" + n] for n in turns]
    pack(list(parts.values()))
    root = to_object("gift", None, None)
    ob = {"box_base": to_object("box_base", parts["box_base"], root)}
    for n, a in turns.items():
        at = rot("z", a) @ np.array([0, -half, S.HINGE_Z])
        ob["wall_" + n] = to_object("wall_" + n, parts["wall_" + n], root, at)
        ob["rib_" + n] = to_object("rib_" + n, parts["rib_" + n], ob["wall_" + n])
    ob["lid"] = to_object("lid", parts["lid"], root, (0, 0, lid_mid))
    ob["rib_lid"] = to_object("rib_lid", parts["rib_lid"], ob["lid"])
    bow = to_object("bow", None, ob["lid"], (0, 0, S.LID_SKIRT / 2 + S.KNOT_Z))
    for n in ("bow_loops", "tail_L", "tail_R"):
        ob[n] = to_object(n, parts[n], bow)
    face = -(lid_half + S.RIB_EDGE * .86 + S.RIB_CROWN + S.STRING_R * 1.9)
    tag = to_object("tag", None, ob["lid"], (S.TAG_PIVOT[0], face, S.TAG_PIVOT[1] - lid_mid))
    for n in ("tag_card", "tag_string"):
        ob[n] = to_object(n, parts[n], tag)
    np.savez(os.path.join(out, "cache", "outlines.npz"), **{k: v for p in parts.values() for k, v in p.lines.items()})
    tris = {n: sum(len(p.vertices) - 2 for p in o.data.polygons) for n, o in ob.items()}
    print("  triangles:", tris, "total", sum(tris.values()))
    glb = os.path.join(out, "gift.glb")
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", export_yup=True, export_apply=False, export_animations=False,
                              export_morph=True, export_morph_normal=True, export_morph_tangent=False, export_tangents=False,
                              export_image_format="NONE", export_extras=False, export_cameras=False, export_lights=False)
    print(f"  gift.glb {os.path.getsize(glb) / 1024:.0f} KB before compression")
    if spp:
        t = time.time()
        # the knot never moves on the lid, so it may shade it: a stand-in with only the knot
        k = Part()
        bl = parts["bow_loops"]
        pid = np.concatenate(bl.patch)
        sel = pid == bl.knot
        first = int(np.argmax(sel))
        k.add(np.concatenate(bl.V)[sel], [[i - first for i in f] for f in bl.F if f[0] >= first], np.zeros((sel.sum(), 2)), "ribbon")
        k.uv1 = np.zeros((sel.sum(), 2))
        ko = to_object("knot_only", k, None, (0, 0, S.BOX_H + S.KNOT_Z))
        groups = [([ob["box_base"]], [])]
        groups += [([ob["wall_" + n], ob["rib_" + n]], []) for n in turns]
        groups += [([ob["lid"], ob["rib_lid"]], [ko]), ([ob["bow_loops"]], []), ([ob["tail_L"]], [ko]), ([ob["tail_R"]], [ko]),
                   ([ob["tag_card"], ob["tag_string"]], [])]
        bake_ao(groups, os.path.join(out, "gift-ao.png"), spp, [b for p in papers for b in p.boxes],
                [b for p in parts.values() for b in p.boxes],
                [(extent(p, k), p.where[k], fn) for p in parts.values() for k, fn in p.shade.items()],
                [(extent(p, k), p.where[k], v) for p in parts.values() for k, v in p.lift.items()])
        print(f"  gift-ao.png in {time.time() - t:.0f} s")


# =========================================================== textures
def periodic_noise(n, fx, fy, seed):
    """Smooth noise that tiles; fx, fy = how many bumps across each way."""
    g = np.random.default_rng(seed)
    f = np.fft.fft2(g.normal(size=(n, n)))
    ky, kx = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n, indexing="ij")
    f *= np.exp(-(kx / fx) ** 2 - (ky / fy) ** 2)
    a = np.fft.ifft2(f).real
    return (a - a.mean()) / a.std()


def normal_map(h, across, up=None):
    """across, up: strength of the relief sideways and up and down."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 * across
    dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) / 2 * (across if up is None else up)          # rows run down, green points up
    n = unit(np.stack([-dx, -dy, np.ones_like(h)], -1))
    return n * .5 + .5


def make_textures(out):
    n = 512
    y, x = np.mgrid[0:n, 0:n] / n
    # linen paper: straight crossing threads of uneven thickness, a few thick ones, pressed fairly flat
    k = 40
    wx = .030 * periodic_noise(n, 1.5, 6, 1)
    wy = .030 * periodic_noise(n, 6, 1.5, 3)
    a, b = x * k + wx, y * k + wy
    ia, ib = np.floor(a + .5), np.floor(b + .5)
    g = np.random.default_rng(12)
    fat_a, fat_b = g.uniform(.90, 1.08, k), g.uniform(.90, 1.08, k)
    wa, wb = fat_a[(ia % k).astype(int)], fat_b[(ib % k).astype(int)]
    warp, weft = np.clip(np.cos(math.pi * (a - ia) / wa), 0, 1) ** .7, np.clip(np.cos(math.pi * (b - ib) / wb), 0, 1) ** .7
    # each thread rises over one neighbour and dips under the next
    rise_a, rise_b = .5 + .5 * np.cos(math.pi * (b + ia)), .5 - .5 * np.cos(math.pi * (a + ib))
    fat_a2, fat_b2 = 1 + .11 * periodic_noise(n, 34, 12, 5), 1 + .11 * periodic_noise(n, 12, 34, 6)        # thick and thin places along a thread
    top_a, top_b = warp * wa * (.12 + .88 * rise_a) * fat_a2, weft * wb * (.12 + .88 * rise_b) * fat_b2
    h = np.maximum(top_a, top_b) + .04 * periodic_noise(n, 70, 70, 7)
    f = np.fft.fft2(h)
    ky, kx = np.meshgrid(np.fft.fftfreq(n), np.fft.fftfreq(n), indexing="ij")
    h = np.fft.ifft2(f * np.exp(-(kx ** 2 + ky ** 2) / (2 * .14 ** 2))).real
    save_png(os.path.join(out, "linen-normal.png"), normal_map(h, 4.4, 1.7))           # light comes from above, which favours level threads: this evens the two out
    # the same weave as roughness: thread tops are pressed smoother than the gaps, and threads differ a little.
    # Stored as the roughness itself (grey .62 = .62); the pictures also use it for a slight change of tone.
    t = (h - h.mean()) / h.std()
    each = np.where(top_a > top_b, fat_a[(ia % k).astype(int)], fat_b[(ib % k).astype(int)])
    r = -.75 * t + .6 * (each - each.mean()) / each.std()
    r = np.clip(r / 1.6, -1, 1)
    save_png(os.path.join(out, "linen-rough.png"), S.FINISH["paper"][0] + S.PAPER_ROUGH * r)
    # satin: very fine threads along the ribbon, each a little higher or lower than the next, and nothing slower than that
    k = 110
    a = x * k + .06 * periodic_noise(n, 2, 3, 9)
    ia = (np.floor(a + .5) % k).astype(int)
    lift = np.random.default_rng(5).normal(0, .30, k)
    h = .5 * np.cos(TAU * a) + lift[ia] * (.5 + .5 * np.cos(TAU * a)) + .07 * np.cos(TAU * 96 * y + math.pi * (ia % 5) * .8)
    save_png(os.path.join(out, "satin-normal.png"), normal_map(h, .55))
    print("  linen-normal.png, linen-rough.png, satin-normal.png, 512 each")


def find_logo(arg):
    for f in (arg, os.path.join(REPO, "tc-a681217105c4", "img", "logo-v.png"), os.path.join(REPO, "tc-2f06d237f3ee", "demo", "img", "logo-v.png")):
        if f and os.path.exists(f):
            return f
    sys.exit("Logo not found. Pass --logo.")


def make_tag(out, logo, fonts):
    """Tag artwork, set as a small page and photographed so the lettering is spaced properly."""
    import base64
    w, h = S.TAG_PX
    enc = lambda f: base64.b64encode(open(f, "rb").read()).decode()
    font = os.path.join(fonts, "montserrat-latin-600-normal.woff2")
    page = f"""<!doctype html><meta charset=utf-8><style>
    @font-face{{font-family:M;src:url(data:font/woff2;base64,{enc(font)}) format('woff2')}}
    html,body{{margin:0;background:{S.CARD}}}
    .c{{position:relative;width:{w}px;height:{h}px;overflow:hidden;background:{S.CARD}}}
    .b{{position:absolute;left:0;right:0;height:20px;background:{S.GREEN}}}
    img{{position:absolute;left:50%;top:106px;width:640px;transform:translateX(-50%)}}
    p{{position:absolute;left:0;right:0;top:458px;margin:0;text-align:center;font:600 66px/1.1 M;letter-spacing:-.2px;color:{S.NAVY}}}
    </style><div class=c><div class=b style=top:0></div><div class=b style=bottom:0></div>
    <img src="data:image/png;base64,{enc(logo)}"><p>{S.TAG_TEXT}</p></div>"""
    with tempfile.TemporaryDirectory() as d:
        open(os.path.join(d, "t.html"), "w").write(page)
        js = ("const{chromium}=require('playwright');(async()=>{const b=await chromium.launch();"
              f"const p=await b.newPage({{viewport:{{width:{w},height:{h}}}}});await p.goto('file://{d}/t.html');"
              "await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(200);"
              f"await p.screenshot({{path:{json.dumps(os.path.join(out, 'tag-card.png'))}}});await b.close()}})()")
        subprocess.run(["node", "-e", js], check=True, timeout=60)
    print("  tag-card.png", w, "x", h)


# =========================================================== opening the finished file
TREE = {
    "gift": ["box_base", "wall_front", "wall_back", "wall_left", "wall_right", "lid"],
    "wall_front": ["rib_front"], "wall_back": ["rib_back"], "wall_left": ["rib_left"], "wall_right": ["rib_right"],
    "lid": ["rib_lid", "bow", "tag"], "bow": ["bow_loops", "tail_L", "tail_R"], "tag": ["tag_card", "tag_string"],
}
KEYS = {"bow_loops": {"release"}, "tail_L": {"sway", "release"}, "tail_R": {"sway", "release"}}
FALL = dict(wall_front=("x", math.pi / 2), wall_back=("x", -math.pi / 2), wall_right=("y", math.pi / 2), wall_left=("y", -math.pi / 2))


def load_glb(out):
    import bpy
    s = fresh_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(out, "gift.glb"))
    for o in s.objects:
        o.rotation_mode = "XYZ"
    return s, {o.name: o for o in s.objects}


def pose(ob, walls=0.0, lift=(0, 0, 0), lid=(0, 0, 0), release=0.0, sway=0.0, tag=(0, 0, 0)):
    for n, (ax, a) in FALL.items():
        ob[n].rotation_euler = [a * walls if ax == k else 0 for k in "xyz"]
    ob["lid"].location = np.array([0, 0, S.BOX_H - S.LID_SKIRT / 2]) + lift
    ob["lid"].rotation_euler = lid
    ob["tag"].rotation_euler = tag
    for n, ks in KEYS.items():
        for k in ks:
            b = ob[n].data.shape_keys.key_blocks[k]
            b.slider_min = -1.0
            b.value = release if k == "release" else sway


def world_points(o):
    import bpy
    bpy.context.view_layer.update()
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = e.to_mesh()
    a = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", a)
    m = np.array(e.matrix_world)
    e.to_mesh_clear()
    return a.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]


def solid(ob, names):
    """A ray-castable copy of some parts as posed now, and which part each triangle belongs to."""
    import bpy
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    V, F, who, n = [], [], [], 0
    for k in names:
        e = ob[k].evaluated_get(dg)
        me = e.to_mesh()
        m = np.array(e.matrix_world)
        v = np.array([x.co for x in me.vertices]) @ m[:3, :3].T + m[:3, 3]
        for p in me.polygons:
            F.append(tuple(i + n for i in p.vertices))
            who.append(k)
        V += v.tolist()
        n += len(v)
        e.to_mesh_clear()
    return BVHTree.FromPolygons(V, F), np.array(V), F, who


def bow_checks(ob, check):
    import bpy
    from mathutils import Vector
    bow = ["bow_loops", "tail_L", "tail_R"]
    c = np.array([0, 0, S.BOX_H + S.KNOT_Z])
    for rel, sw in ((0, 0), (0, -1), (0, 1), (.5, 0), (1, 0)):
        pose(ob, release=rel, sway=sw)
        bpy.context.view_layer.update()
        T = {n: solid(ob, [n]) for n in bow + ["tag_card"]}
        far = {}
        for a, b in (("tail_L", "bow_loops"), ("tail_R", "bow_loops"), ("tail_L", "tail_R"), ("tail_L", "tag_card"), ("tail_R", "tag_card")):
            hit = T[a][0].overlap(T[b][0])
            far[a, b] = max([0] + [np.linalg.norm((T[a][1][list(T[a][2][i])].mean(0) - c)[:2]) for i, _ in hit])
        lim = .055 if rel == 0 else .11                       # the knot itself has opened by then
        check(max(far.values()) < lim, f"release {rel}, sway {sw}: bow parts only meet inside the knot (" + ", ".join(f"{a[-1]}-{b[:3]} {v:.3f}" for (a, b), v in far.items()) + ")")
    # looking at the knot from every side the customer can reach: the first thing met must be an outside
    for rel in (0, 1):
        pose(ob, release=rel)
        tree, _, _, who = solid(ob, bow + ["rib_lid", "lid"])
        bad, n = 0, 0
        for yaw in range(-180, 180, 15):
            for up in (4, 12, 20, 32, 50):
                eye = np.array(orbit(c, yaw, up, 3))
                f = unit(c - eye)
                r = unit(np.cross(f, (0, 0, 1)))
                u = np.cross(r, f)
                for x in np.linspace(-.09, .09, 25):
                    for y in np.linspace(-.05, .09, 21):
                        o = eye + r * x + u * y
                        hit, nn, i, _ = tree.ray_cast(Vector(o), Vector(f))
                        if hit:
                            n += 1
                            bad += np.dot(nn, f) > .02
        check(bad / n < .0015, f"release {rel}: no view into the knot or a ribbon from any side ({bad} of {n} rays)")
    pose(ob)


def outside_check(ob, check):
    """The page draws one side of every face. Seen from outside, the first face met must always be a front."""
    import bpy
    from mathutils import Vector
    pose(ob)
    bpy.context.view_layer.update()
    tree, _, _, who = solid(ob, [n for n, o in ob.items() if o.type == "MESH"])
    seen, bad = {}, {}
    rays = [(yaw, up) for yaw in range(-180, 180, 30) for up in (2, 17, 45, 75)]
    for yaw, up in rays:
        to = np.array([0, 0, .40])
        f = unit(to - np.array(orbit(to, yaw, up, 4)))
        r = unit(np.cross(f, (0, 0, 1)))
        u = np.cross(r, f)
        aim = [to + r * x + u * y for x in np.linspace(-.65, .65, 66) for y in np.linspace(-.62, .62, 62)]
        a = math.radians(yaw)                                    # and, closely, down the ribbon to the floor on each side
        side = np.array([math.sin(a), -math.cos(a), 0]) * (S.BOX_W / 2)
        if yaw % 90 == 0 and up < 20:
            aim += [side + r * x + (0, 0, z) for x in np.linspace(-.05, .05, 9) for z in np.linspace(.0004, .012, 24)]
        for o in aim:
            hit, nn, i, _ = tree.ray_cast(Vector(o - f * 3), Vector(f))
            if hit:
                seen[who[i]] = seen.get(who[i], 0) + 1
                bad[who[i]] = bad.get(who[i], 0) + (np.dot(nn, f) > .02)
    worst = max(bad, key=lambda k: bad[k] / seen[k])
    check(all(bad[k] <= .004 * seen[k] for k in bad), f"no part is inside out seen from outside (worst {worst}: {bad[worst]} of {seen[worst]} rays)")


def outline_check(out, check):
    for n, g in np.load(os.path.join(out, "cache", "outlines.npz")).items():
        a = outline_angles(g)[1:-1, [0, -1]][np.linalg.norm(g[1:-1, g.shape[1] // 2], axis=1) > .07]
        check(a.max() < 9 and np.percentile(a, 90) < 5.5, f"{n}: outline turns {np.percentile(a, 90):.1f} degrees or less at nine points in ten, {a.max():.1f} at most")


def verify(out):
    s, ob = load_glb(out)
    bad = []

    def check(ok, what):
        print("  ok  " if ok else "  FAIL", what)
        if not ok:
            bad.append(what)
    names = set(TREE) | {c for v in TREE.values() for c in v}
    check(names == set(ob), "node names are exactly the agreed ones" + ("" if names == set(ob) else f" {names ^ set(ob)}"))
    check(all(ob[c].parent and ob[c].parent.name == p for p, cs in TREE.items() for c in cs), "every part hangs from the agreed parent")
    check(all(max(abs(v) for v in o.matrix_basis.to_euler()) < 1e-5 and max(abs(v - 1) for v in o.scale) < 1e-5 for o in ob.values()),
          "rest rotation is none and scale is 1 everywhere")
    half, lm = S.BOX_W / 2, S.BOX_H - S.LID_SKIRT / 2
    want = dict(gift=(0, 0, 0), box_base=(0, 0, 0), wall_front=(0, -half, S.HINGE_Z), wall_back=(0, half, S.HINGE_Z), wall_right=(half, 0, S.HINGE_Z),
                wall_left=(-half, 0, S.HINGE_Z), lid=(0, 0, lm), bow=(0, 0, S.BOX_H + S.KNOT_Z), tag=(S.TAG_PIVOT[0], None, S.TAG_PIVOT[1]))
    for n, w in want.items():
        g = ob[n].matrix_world.translation
        check(all(b is None or abs(a - b) < 1e-4 for a, b in zip(g, w)), f"pivot of {n}: x {g[0]:.3f}, up {g[2]:.3f}, toward customer {-g[1]:.3f}")
    for n, ks in KEYS.items():
        have = set(k.name for k in ob[n].data.shape_keys.key_blocks) - {"Basis"}
        check(have == ks, f"shape keys of {n}: {sorted(have)}")
    check(not [n for n, o in ob.items() if o.type == "MESH" and n not in KEYS and o.data.shape_keys], "no other shape keys")
    mats = {m.name for o in ob.values() if o.type == "MESH" for m in o.data.materials}
    check(mats == set(MATS), f"materials: {sorted(mats)}")
    meshes = [o for o in ob.values() if o.type == "MESH"]
    check(all(len(o.data.uv_layers) == 2 for o in meshes), "two sets of UVs on every mesh")
    uv = np.concatenate([np.array([d.uv for d in o.data.uv_layers[1].data]) for o in meshes])
    check(uv.min() >= 0 and uv.max() <= 1, "occlusion UVs stay inside the picture")
    wrong, where = 0, {}
    for o in meshes:
        me = o.data
        nn = np.array([c.vector for c in me.corner_normals])
        for p_ in me.polygons:
            if p_.area > 1e-9 and nn[p_.loop_start:p_.loop_start + p_.loop_total].mean(0) @ np.array(p_.normal) <= 0:
                wrong += 1
                where[o.name] = where.get(o.name, 0) + 1
    loose = sum(v for k, v in where.items() if k in KEYS or k in ("tag_string", "rib_lid"))
    check(wrong == loose and loose < 60, f"surface directions agree with the shading ({loose} tiny faces inside folds of the bow and string differ){"" if wrong == loose else " " + str(where)}")
    tris = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)
    check(tris <= 45000, f"{tris} triangles")
    # walls flat
    pose(ob)
    rest = {o.name: world_points(o) for o in meshes}
    check(min(p[:, 2].min() for p in rest.values()) > -1e-5, "nothing below the floor when closed")
    low, box = 9, {}
    for f in np.linspace(0, 1, 13):
        pose(ob, walls=f)
        for n in FALL:
            q = np.concatenate([world_points(ob[n]), world_points(ob[n].children[0])])
            low = min(low, q[:, 2].min())
            box[n] = (q.min(0), q.max(0))
    check(low > 0, f"walls and their ribbon stay above the floor all the way down (lowest {low:.4f})")
    names = list(box)
    hit = [(a, b) for i, a in enumerate(names) for b in names[i + 1:] if (np.minimum(box[a][1], box[b][1]) - np.maximum(box[a][0], box[b][0]))[:2].min() > 1e-4]
    check(not hit, "fallen walls do not overlap")
    floor = world_points(ob["box_base"])
    under = floor[(np.abs(floor[:, :2]).max(1) > half - .009)][:, 2].max()
    check(under < S.HINGE_Z, f"fallen walls lie above the foot (foot {under:.4f}, hinge {S.HINGE_Z})")
    check(floor[:, 2].min() == 0 and abs(np.abs(floor[:, 0]).max() - half) < .0008, "the foot reaches the ground and the full width of the box")
    flat = max(box[n][1][2] for n in names)
    check(flat < .04, f"fallen walls lie flat (highest point {flat:.4f})")
    pose(ob)
    # lid against body
    inner = half + S.LID_OVER - S.LID_BOARD - (S.RIB_EDGE * .86 + S.RIB_CROWN + .0012)
    outer = max(np.abs(rest["rib_front"][:, 1]).max(), rest["rib_right"][:, 0].max())
    check(outer < inner, f"wall ribbon {outer:.4f} clears the inside of the lid {inner:.4f}")
    check(max(rest["rib_" + n][:, 2].max() for n in ("front", "right")) < S.BOX_H - S.LID_BOARD, "wall ribbon clears the lid from below")
    lh = half + S.LID_OVER
    for sw in (0, -1, 1):
        pose(ob, sway=sw)
        for n in ("tail_L", "tail_R"):
            q = world_points(ob[n])
            on = (np.abs(q[:, :2]).max(1) < lh - S.LID_EDGE_R)
            d = q[on][:, 2].min() - S.BOX_H if on.any() else 9
            over = q[(q[:, 2] < S.BOX_H - S.LID_EDGE_R)]
            e = (np.abs(over[:, :2]).max(1) - lh).min() if len(over) else 9
            check(d > 0 and e > 0, f"{n} at sway {sw}: {d:.4f} above the lid, {e:.4f} clear of its side")
    pose(ob)
    q = rest["bow_loops"]
    check(q[:, 2].min() > S.BOX_H, f"the bow rests on the lid without sinking in ({q[:, 2].min() - S.BOX_H:.4f})")
    print(f"  bow: {np.ptp(q[:, 0]):.3f} wide, top {q[:, 2].max() - S.BOX_H:.3f} above the lid")
    t = rest["tag_card"]
    front = -(lh + S.RIB_EDGE * .86 + S.RIB_CROWN)
    check(t[:, 1].max() < front + .0005, f"tag hangs in front of the ribbon ({front - t[:, 1].max():.4f})")
    check(np.abs(t[:, 0]).max() < lh, f"tag stays inside the box ({t[:, 0].min():.3f} to {t[:, 0].max():.3f})")
    hang = math.degrees(math.atan2(S.TAG_W / 2 - S.TAG_EYE[0], S.TAG_H / 2 - S.TAG_EYE[1]))
    check(abs(hang + S.TAG_TILT) < 1, f"tag tilt {-S.TAG_TILT:.1f} matches how it would hang by its own weight ({hang:.1f})")
    outside_check(ob, check)
    bow_checks(ob, check)
    outline_check(out, check)
    print("  result:", "all good" if not bad else f"{len(bad)} to fix")
    return not bad


# =========================================================== stills
def dress(out, facing=False):
    """Materials for the pictures: the same maps the page uses. facing paints the wrong side of any surface red."""
    import bpy
    img = lambda f, data=True: _img(os.path.join(out, f), data)

    def _img(f, data):
        i = bpy.data.images.load(f, check_existing=True)
        i.colorspace_settings.name = "Non-Color" if data else "sRGB"
        return i
    for name in MATS:
        m = bpy.data.materials.get(name)
        m.use_nodes = True
        t = m.node_tree
        t.nodes.clear()
        o, b = t.nodes.new("ShaderNodeOutputMaterial"), t.nodes.new("ShaderNodeBsdfPrincipled")
        t.links.new(b.outputs[0], o.inputs[0])
        col = dict(paper=S.PAPER, paper_in=S.PAPER_IN, board=S.BOARD_EDGE, ribbon=S.GREEN, tag_card=S.CARD, tag_edge=S.CARD, string=S.STRING)[name]
        b.inputs["Base Color"].default_value = linear(col) + [1]
        b.inputs["Roughness"].default_value = S.FINISH[name][0]
        uv = t.nodes.new("ShaderNodeUVMap")
        uv.uv_map = "UVMap"
        if name in ("paper", "ribbon", "paper_in"):
            tile = S.SATIN_TILE if name == "ribbon" else S.LINEN_TILE
            mp, tx, nm = t.nodes.new("ShaderNodeMapping"), t.nodes.new("ShaderNodeTexImage"), t.nodes.new("ShaderNodeNormalMap")
            mp.inputs["Scale"].default_value = (1 / tile,) * 3
            tx.image = img("satin-normal.png" if name == "ribbon" else "linen-normal.png")
            nm.uv_map = "UVMap"
            nm.inputs["Strength"].default_value = S.FINISH[name][1]
            t.links.new(uv.outputs[0], mp.inputs[0])
            t.links.new(mp.outputs[0], tx.inputs[0])
            t.links.new(tx.outputs[0], nm.inputs["Color"])
            t.links.new(nm.outputs[0], b.inputs["Normal"])
        if name in ("paper", "paper_in"):               # the weave also shows as a slight change of sheen and tone
            b.inputs["Specular IOR Level"].default_value = .30           # uncoated paper: a white shine would turn the blue lavender
            rg, lo, hi = t.nodes.new("ShaderNodeTexImage"), S.FINISH["paper"][0] - S.PAPER_ROUGH, S.FINISH["paper"][0] + S.PAPER_ROUGH
            rg.image = img("linen-rough.png")
            t.links.new(mp.outputs[0], rg.inputs[0])
            for sock, mid, half in (("Roughness", S.FINISH[name][0], S.PAPER_ROUGH), ("tone", 1.0, -S.PAPER_TONE)):
                mr = t.nodes.new("ShaderNodeMapRange")
                for k, v in (("From Min", lo), ("From Max", hi), ("To Min", mid - half), ("To Max", mid + half)):
                    mr.inputs[k].default_value = v
                t.links.new(rg.outputs[0], mr.inputs[0])
                if sock != "tone":
                    t.links.new(mr.outputs[0], b.inputs[sock])
                else:
                    sc = t.nodes.new("ShaderNodeVectorMath")
                    sc.operation = "SCALE"
                    sc.inputs[0].default_value = linear(col)
                    t.links.new(mr.outputs[0], sc.inputs["Scale"])
                    t.links.new(sc.outputs[0], b.inputs["Base Color"])
        if name == "paper_in" and os.path.exists(os.path.join(out, "gift-ao.png")):       # the soft shade along the folds is painted in the occlusion map
            u2, ao, mu = t.nodes.new("ShaderNodeUVMap"), t.nodes.new("ShaderNodeTexImage"), t.nodes.new("ShaderNodeVectorMath")
            u2.uv_map, ao.image, mu.operation = next(o.data.uv_layers[1].name for o in bpy.data.objects if o.type == "MESH"), img("gift-ao.png"), "MULTIPLY"
            for a_, c_ in ((u2.outputs[0], ao.inputs[0]), (b.inputs["Base Color"].links[0].from_socket, mu.inputs[0]), (ao.outputs[0], mu.inputs[1]), (mu.outputs[0], b.inputs["Base Color"])):
                t.links.new(a_, c_)
        if name == "ribbon":
            b.inputs["Anisotropic"].default_value = S.SATIN["aniso"]
            b.inputs["Anisotropic Rotation"].default_value = 0
            tg = t.nodes.new("ShaderNodeTangent")
            tg.direction_type, tg.uv_map = "UV_MAP", "UVMap"
            t.links.new(tg.outputs[0], b.inputs["Tangent"])
            b.inputs["Metallic"].default_value = 0
            b.inputs["Sheen Weight"].default_value = S.SATIN["sheen"]
            b.inputs["Sheen Roughness"].default_value = S.SATIN["sheen_rough"]
            b.inputs["Sheen Tint"].default_value = linear(S.SATIN["sheen_tint"]) + [1]
            b.inputs["Specular IOR Level"].default_value = S.SATIN["specular"]
        if name == "tag_card":
            tx = t.nodes.new("ShaderNodeTexImage")
            tx.image = img("tag-card.png", False)
            tx.extension = "EXTEND"
            t.links.new(uv.outputs[0], tx.inputs[0])
            t.links.new(tx.outputs[0], b.inputs["Base Color"])
        if facing:
            g, e, x = t.nodes.new("ShaderNodeNewGeometry"), t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeMixShader")
            e.inputs[0].default_value = (4, 0, 0, 1)
            for a, c in ((g.outputs["Backfacing"], x.inputs[0]), (b.outputs[0], x.inputs[1]), (e.outputs[0], x.inputs[2]), (x.outputs[0], o.inputs[0])):
                t.links.new(a, c)


def area(name, at, to, size, watts, col=(1, 1, 1), spread=180):
    import bpy
    from mathutils import Vector
    l = bpy.data.lights.new(name, "AREA")
    l.shape = "RECTANGLE"
    l.size, l.size_y = size
    l.energy, l.color, l.spread = watts, col, math.radians(spread)
    o = bpy.data.objects.new(name, l)
    o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def stage():
    """Deep navy stage, one pool of light, a faint green rim."""
    import bpy
    s = bpy.context.scene
    w = s.world
    w.use_nodes = True
    t = w.node_tree
    t.nodes.clear()
    N = t.nodes.new
    out, mix, cam, soft, lp = N("ShaderNodeOutputWorld"), N("ShaderNodeMixShader"), N("ShaderNodeBackground"), N("ShaderNodeBackground"), N("ShaderNodeLightPath")
    tc, mp, gr, rp = N("ShaderNodeTexCoord"), N("ShaderNodeMapping"), N("ShaderNodeTexGradient"), N("ShaderNodeValToRGB")
    gr.gradient_type = "SPHERICAL"
    mp.inputs["Location"].default_value = (-.5 * 1.45, -.52 * 1.25, 0)
    mp.inputs["Scale"].default_value = (1.45, 1.25, 0)
    rp.color_ramp.interpolation = "EASE"
    rp.color_ramp.elements[0].color = linear(S.NAVY_DEEP) + [1]
    rp.color_ramp.elements[1].color = linear("#013a78") + [1]
    e = rp.color_ramp.elements.new(.55)
    e.color = linear(S.NAVY) + [1]
    t.links.new(tc.outputs["Window"], mp.inputs[0])
    t.links.new(mp.outputs[0], gr.inputs[0])
    t.links.new(gr.outputs[0], rp.inputs[0])
    t.links.new(rp.outputs[0], cam.inputs[0])
    soft.inputs[0].default_value = (.12, .20, .30, 1)
    soft.inputs[1].default_value = .55
    t.links.new(lp.outputs["Is Camera Ray"], mix.inputs[0])
    t.links.new(soft.outputs[0], mix.inputs[1])
    t.links.new(cam.outputs[0], mix.inputs[2])
    t.links.new(mix.outputs[0], out.inputs[0])
    # floor: lit navy near the box, melting into the backdrop
    bpy.ops.mesh.primitive_plane_add(size=9)
    f = bpy.context.object
    f.name = "stage_floor"
    m = bpy.data.materials.new("stage")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    N = t.nodes.new
    o, mx, tr, b = N("ShaderNodeOutputMaterial"), N("ShaderNodeMixShader"), N("ShaderNodeBsdfTransparent"), N("ShaderNodeBsdfPrincipled")
    g, ln, mr = N("ShaderNodeNewGeometry"), N("ShaderNodeVectorMath"), N("ShaderNodeMapRange")
    ln.operation = "LENGTH"
    mr.interpolation_type = "SMOOTHERSTEP"
    for k, v in (("From Min", .40), ("From Max", 1.2), ("To Min", 1), ("To Max", 0)):
        mr.inputs[k].default_value = v
    b.inputs["Base Color"].default_value = linear("#16406f") + [1]
    b.inputs["Roughness"].default_value = .75
    b.inputs["Specular IOR Level"].default_value = .30
    t.links.new(g.outputs["Position"], ln.inputs[0])
    t.links.new(ln.outputs["Value"], mr.inputs[0])
    t.links.new(mr.outputs[0], mx.inputs[0])
    t.links.new(tr.outputs[0], mx.inputs[1])
    t.links.new(b.outputs[0], mx.inputs[2])
    # the last stretch before the box goes dark, as it does under a heavy thing on a table
    ao, cm, cn = N("ShaderNodeAmbientOcclusion"), N("ShaderNodeMapRange"), N("ShaderNodeVectorMath")
    ao.inputs["Distance"].default_value = .17
    ao.samples = 16
    for k, v in (("From Min", .48), ("From Max", .98), ("To Min", .05), ("To Max", 1)):
        cm.inputs[k].default_value = v
    cn.operation = "SCALE"
    cn.inputs[0].default_value = linear("#16406f")
    t.links.new(ao.outputs["AO"], cm.inputs[0])
    t.links.new(cm.outputs[0], cn.inputs["Scale"])
    t.links.new(cn.outputs[0], b.inputs["Base Color"])
    t.links.new(mx.outputs[0], o.inputs[0])
    f.data.materials.append(m)
    def group(name, objs):
        c = bpy.data.collections.new(name)
        for o in objs:
            c.objects.link(o)
        return c
    gift = [o for o in s.objects if o.type == "MESH" and not o.name.startswith("stage")]
    green = [o for o in gift if any(m.name == "ribbon" for m in o.data.materials) and o.name != "box_base"]
    ribbons, ground = group("ribbons_only", green), group("floor_only", [f])
    paper = group("all_but_ribbon", [o for o in gift if o not in green])
    area("key", (-2.0, -1.75, 2.25), (0, 0, .42), (1.6, 1.6), 84, (1, .97, .93))
    # in front: a tall narrow strip for the ribbon's sheen, and a soft light on the tag and the paper
    low = area("sheen", (-.16, -1.10, .13), (0, -.41, .30), (.16, .30), .55, (1, .99, .93))        # a low card that the upright ribbon reflects
    low.light_linking.receiver_collection, low.visible_camera = ribbons, False
    area("strip", (-.75, -2.6, .95), (0, 0, .45), (.26, 1.5), 5.5, (1, .99, .96), 70).light_linking.receiver_collection = ribbons
    area("front", (.60, -1.95, 1.45), (.05, -.4, .50), (.9, .7), 30, (1, .98, .95)).light_linking.receiver_collection = paper
    area("top", (.3, .4, 2.6), (0, 0, .6), (1.3, .7), 26, (.90, .97, 1))
    # the green edge light belongs to the ribbon; the blue paper gets a cool white one, so the brand blue stays blue
    for x, y, z, w, h, watts in ((.95, 2.3, 1.35, .8, 1.5, 17), (-1.05, 2.2, 1.2, .8, 1.3, 12)):
        area("rim_green", (x, y, z), (0, 0, .5), (w, h), watts, (.50, 1, .20)).light_linking.receiver_collection = ribbons
        area("rim_cool", (x, y, z), (0, 0, .5), (w, h), watts * .47, (.52, .84, 1)).light_linking.receiver_collection = paper
    area("side", (2.6, -.5, 1.2), (.2, 0, .35), (.9, 1.2), 10, (.80, .90, 1))
    area("pool", (-.15, -1.0, 3.4), (0, -.55, 0), (1.2, 1.2), 15, (.92, .96, 1), 46).light_linking.receiver_collection = ground


def camera(at, to, lens, shift=(0, 0)):
    import bpy
    from mathutils import Vector
    s = bpy.context.scene
    c = bpy.data.cameras.new("cam")
    c.lens, c.shift_x, c.shift_y = lens, *shift
    c.sensor_fit = "HORIZONTAL"
    o = bpy.data.objects.new("cam", c)
    o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    s.collection.objects.link(o)
    s.camera = o


def orbit(to, yaw, up, far):
    y, u = math.radians(yaw), math.radians(up)
    return (to[0] + far * math.sin(y) * math.cos(u), to[1] - far * math.cos(y) * math.cos(u), to[2] + far * math.sin(u))


# name: size, look at, yaw (right), height angle, distance, lens, pose
SHOTS = {
    "hero": ((780, 1000), (.0, 0, .395), 24, 17, 4.6, 118, {}),
    "bow": ((1000, 760), (.0, -.07, .70), 20, 20, 3.0, 142, {}),
    "tag": ((1000, 700), (.055, -.44, .455), 12, 6, 2.6, 170, {}),
    "lid": ((1000, 700), (.33, -.36, .50), 40, -6.5, 2.4, 190, {}),
    "knot": ((900, 700), (.0, -.05, .665), 14, 24, 2.4, 300, {}),
    "front": ((900, 1000), (0, 0, .40), 0, 9, 4.4, 128, {}),
    "left": ((780, 1000), (0, 0, .395), -35, 17, 4.6, 118, {}),
    "back": ((780, 1000), (0, 0, .395), 204, 17, 4.6, 118, {}),
    "top": ((900, 900), (0, 0, .50), 20, 62, 4.4, 116, {}),
    "base": ((1000, 560), (.05, -.41, .05), 14, 8, 2.0, 190, {}),
    "pose-lid": ((780, 900), (.05, 0, .62), 24, 14, 5.0, 92, dict(lift=(.14, 0, .42), lid=(math.radians(-16), math.radians(20), .1), tag=(math.radians(-14), math.radians(10), 0))),
    "pose-walls": ((1000, 760), (0, 0, .12), 24, 30, 5.0, 82, dict(walls=1.0, lift=(0, 0, 40))),
    "pose-half": ((900, 900), (0, 0, .35), 24, 20, 5.0, 82, dict(walls=.45, lift=(0, 0, .55), lid=(.2, -.12, 0), release=.5)),
    "pose-release": ((1000, 760), (.0, -.05, .71), 20, 20, 3.0, 140, dict(release=1.0)),
    "pose-sway-a": ((900, 800), (.06, -.1, .56), 16, 22, 3.4, 118, dict(sway=-1.0, tag=(0, math.radians(-9), 0))),
    "pose-sway-b": ((900, 800), (.06, -.1, .56), 16, 22, 3.4, 118, dict(sway=1.0, tag=(math.radians(-9), math.radians(9), 0))),
}


def stills(out, where, shots, scale, spp, facing=False):
    import bpy
    s, ob = load_glb(out)
    dress(out, facing)
    stage()
    s.cycles.samples = spp
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 6
    s.render.use_persistent_data = True
    s.view_settings.view_transform = "Khronos PBR Neutral"
    s.view_settings.look = "None"
    s.render.image_settings.file_format = "PNG"
    for n in (shots.split(",") if shots else [k for k in SHOTS if k != "knot"]):
        size, to, yaw, up, far, lens, ps = SHOTS[n]
        pose(ob, **ps)
        camera(orbit(to, yaw, up, far), to, lens)
        s.render.resolution_x, s.render.resolution_y = size
        s.render.resolution_percentage = int(scale * 100)
        s.render.filepath = os.path.join(where, f"box-{n}.png")
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"  box-{n}.png in {time.time() - t:.0f} s")


# =========================================================== run
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("steps", nargs="+", choices=["textures", "tag", "model", "verify", "stills"])
    ap.add_argument("--out", required=True)
    ap.add_argument("--stills")
    ap.add_argument("--fonts", default=os.path.join(REPO, "node_modules/@fontsource/montserrat/files"))
    ap.add_argument("--logo")
    ap.add_argument("--fresh", action="store_true")
    ap.add_argument("--ao-spp", type=int, default=24, help="0 skips the occlusion map")
    ap.add_argument("--shots", default="")
    ap.add_argument("--scale", type=float, default=1.0)
    ap.add_argument("--spp", type=int, default=192)
    ap.add_argument("--facing", action="store_true", help="paint the wrong side of every surface red")
    a = ap.parse_args()
    a.stills = a.stills or os.path.join(a.out, "stills")
    os.makedirs(a.out, exist_ok=True)
    os.makedirs(a.stills, exist_ok=True)
    for st in a.steps:
        print(st)
        if st == "textures":
            make_textures(a.out)
        elif st == "tag":
            make_tag(a.out, find_logo(a.logo), a.fonts)
        elif st == "model":
            build_model(a.out, a.fresh, a.ao_spp)
        elif st == "verify":
            verify(a.out)
        else:
            stills(a.out, a.stills, a.shots, a.scale, a.spp, a.facing)


if __name__ == "__main__":
    main()
