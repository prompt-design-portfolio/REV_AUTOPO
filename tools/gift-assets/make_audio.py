"""Sound set for the gift page.

    python make_audio.py            write audio/sprite.m4a and audio/sprite.json
    python make_audio.py --check    decode the finished file and measure every cue
    python make_audio.py --wav DIR  also write each cue, and the film as one mix, as WAV

Needs numpy and the ffmpeg command. Every sound is calculated here from sines and
noise with a fixed random seed. No recording or sample is used, so there is nothing
to license.

How the set is organised
  * One small room for everything: near, wooden, soft. Nothing louder than the unlock.
  * The tune is sol, la, ti, do. The three keys are G, A, B. The landing chord is
    G, D, A. No tuned sound before the unlock contains a C, so the unlock is the
    first time the ear gets home.
  * No bass before the unlock either: every other cue is cut below about 120 Hz.
  * The unlock's bass carries its own overtones, because a phone speaker cannot
    play the bottom note itself.
"""
import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import wave
import zlib
from pathlib import Path

import numpy as np

SR = 44100
SEED = 681217
BITRATE = "44k"        # with this encoder setting the file comes out nearer 55k
PAD = 0.080          # silence between cues, seconds
LEAD = 0.100         # silence before the first cue
OUT = Path(__file__).resolve().parents[2] / "tc-a681217105c4" / "audio"

# How loud each cue is when the page plays it: loudest 0.4 s, in LUFS.
LOUDNESS = {
    "tap": -42.0,
    "crouch": -29.0, "knock": -26.0, "breath": -28.0, "freeze": -41.0,
    "pop": -22.5, "whoosh": -26.5, "rustle": -30.0, "pat": -29.0,
    "swell": -24.0, "land": -19.5,
    "slide": -30.0, "seat": -26.5, "unlatch": -32.0, "tilt": -28.0,
    "glass1": -28.0, "glass2": -27.6, "glass3": -27.2, "glass4": -26.8,
    "lock_open": -33.0, "lock_snap": -25.5, "seal": -28.5, "grid": -31.0,
    "keyfly": -34.0, "key1": -22.5, "key2": -22.0, "key3": -21.5,
    "lights_down": -31.0, "turn": -23.0, "seam": -30.0,
    "unlock": -15.0, "shine": -31.0, "idle_shimmer": -36.0,
}
PEAK_CEILING = -2.2  # dB, before encoding, so the finished file stays below -1

NOTE = {"G3": 196.00, "C2": 65.41, "C3": 130.81, "C4": 261.63, "D4": 293.66,
        "E4": 329.63, "G4": 392.00, "A4": 440.00, "B4": 493.88, "C5": 523.25,
        "D5": 587.33, "E5": 659.26, "G5": 783.99, "A5": 880.00, "B5": 987.77,
        "C6": 1046.50, "D6": 1174.66, "E6": 1318.51, "G6": 1567.98, "A6": 1760.00,
        "B6": 1975.53, "C7": 2093.00, "D7": 2349.32, "E7": 2637.02, "G7": 3135.96,
        "A7": 3520.00}


# ---------------------------------------------------------------- building blocks

def secs(d):
    return np.arange(int(round(d * SR))) / SR


def conv(a, b):
    n = len(a) + len(b) - 1
    m = 1 << int(np.ceil(np.log2(n)))
    return np.fft.irfft(np.fft.rfft(a, m) * np.fft.rfft(b, m), m)[:n]


def _filter(x, response):
    m = 1 << int(np.ceil(np.log2(len(x) + SR // 4)))
    s = 2j * np.pi * np.fft.rfftfreq(m, 1 / SR)
    return np.fft.irfft(np.fft.rfft(x, m) * response(s), m)[:len(x)]


def lp(x, fc, stages=1):
    w = 2 * np.pi * fc
    return _filter(x, lambda s: (w * w / (s * s + 1.414 * w * s + w * w)) ** stages)


def hp(x, fc, stages=1):
    w = 2 * np.pi * fc
    return _filter(x, lambda s: (s * s / (s * s + 1.414 * w * s + w * w)) ** stages)


def ramp(t, a, b):
    """0 at a, 1 at b, smooth."""
    u = np.clip((t - a) / (b - a), 0, 1)
    return u * u * (3 - 2 * u)


def bell_curve(f, centre, octaves):
    return np.exp(-0.5 * (np.log2(np.maximum(f, 1.0) / centre) / octaves) ** 2)


def air(dur, shape, rng):
    """Noise whose colour changes over time. shape(t, f) gives the level."""
    n, hop = 1024, 256
    total = int(round(dur * SR))
    frames = total // hop + 6
    src = rng.standard_normal(frames * hop + n)
    win = np.sin(np.pi * (np.arange(n) + 0.5) / n)
    f = np.fft.rfftfreq(n, 1 / SR)
    out = np.zeros(frames * hop + n)
    for i in range(frames):
        t = max(0.0, (i * hop + n / 2 - n) / SR)
        spec = np.fft.rfft(src[i * hop:i * hop + n] * win) * shape(min(t, dur), f)
        out[i * hop:i * hop + n] += np.fft.irfft(spec, n) * win
    return out[n:n + total] / 2


def contact(ms):
    """The push of a soft or hard thing touching: longer is softer."""
    n = max(3, int(ms * SR / 1000))
    p = 0.5 - 0.5 * np.cos(2 * np.pi * (np.arange(n) + 0.5) / n)
    return p / p.sum()


def strike(dur, modes, ms):
    """Something solid being touched. modes: (frequency, level, seconds to fade)."""
    t = secs(dur)
    y = np.zeros_like(t)
    for f, a, t60 in modes:
        y += a * np.sin(2 * np.pi * f * t) * 10 ** (-3 * t / t60)
    return conv(y, contact(ms))[:len(t)]


def chime(dur, modes, attack):
    """A small bell that fades in instead of being struck. attack in seconds."""
    t = secs(dur)
    return sum(a * np.sin(2 * np.pi * f * t) * 10 ** (-3 * t / d) for f, a, d in modes) * ramp(t, 0, attack)


def scaled(modes, k, rng=None, spread=0.0):
    out = []
    for f, a, d in modes:
        j = 1 + (rng.uniform(-spread, spread) if rng is not None else 0)
        out.append((f * k * j, a * (1 + (rng.uniform(-.2, .2) if rng is not None else 0)), d))
    return out


def puff(dur, centre, octaves, attack, decay, rng):
    """A short breath of noise."""
    t = secs(dur)
    y = air(dur, lambda _t, f: bell_curve(f, centre, octaves), rng)
    y /= np.sqrt(np.mean(y ** 2)) + 1e-12
    return y * ramp(t, 0, attack) * np.exp(-np.maximum(t - attack, 0) / decay)


def place(dst, src, at, gain=1.0):
    i = int(round(at * SR))
    n = min(len(src), len(dst) - i)
    if n > 0:
        dst[i:i + n] += gain * src[:n]


def rough(dur, rate, depth, rng):
    """A slow uneven wobble around 1: hand movement, texture."""
    n = int(round(dur * SR))
    w = lp(rng.standard_normal(n + 4096), rate, 2)[4096:4096 + n]
    w /= np.std(w) + 1e-12
    return np.clip(1 + depth * w, 0.05, 2.5)


def rub(dur, rate, level, resonances, rng):
    """Dry friction: many tiny slips, closer together as rate(t) rises."""
    n = int(round(dur * SR))
    clicks = np.zeros(n)
    t = 0.002
    while t < dur:
        clicks[min(n - 1, int(t * SR))] += level(t) * rng.uniform(0.5, 1.0)
        t += (1 / rate(t)) * rng.uniform(0.5, 1.8)
    y = np.zeros(n)
    for f, a, d in resonances:
        k = secs(d * 1.5)
        y += a * conv(clicks, np.sin(2 * np.pi * f * k) * 10 ** (-3 * k / d))[:n]
    return y


_rooms = {}


def room(x, wet, size="near", longer=0.0):
    """Early reflections of a small furnished room, then a short soft tail."""
    if size not in _rooms:
        rng = np.random.default_rng(SEED + len(size))
        t60, length, tail = {"near": (0.22, 0.26, 0.10), "warm": (0.95, 1.1, 0.085)}[size]
        t = secs(length)
        ir = np.zeros_like(t)
        for ms, g in ((5.3, .50), (8.9, -.36), (13.1, .30), (18.7, -.22), (24.9, .17), (33.7, .12)):
            ir[int(ms * SR / 1000)] += g
        ir = lp(ir, 3600)
        d = lp(rng.standard_normal(len(t)), 2600) * 10 ** (-3 * t / t60) * ramp(t, .008, .035)
        d *= tail / np.sqrt(np.sum(d[:SR // 20] ** 2) / 8)
        _rooms[size] = hp(ir + d, 200)
    y = np.concatenate([x, np.zeros(int(longer * SR))])
    return y + wet * conv(y, _rooms[size])[:len(y)]


def mallet(freq, dur, ring=1.2, bright=1.0, rng=None):
    """The voice of the piece: a soft wooden bar with a small bell inside it."""
    t = secs(dur)
    bar = strike(dur, [(freq, 1.0, ring), (freq * 1.0012, .35, ring * .8),
                       (freq * 3.99, .15 * bright, ring * .20),
                       (freq * 9.1, .030 * bright, ring * .06)], 1.0)
    b = freq * 2
    chime = strike(dur, [(b, .36 * bright, ring * 1.6), (b * 1.0016, .17 * bright, ring),
                         (b * 2.003, .11 * bright, ring * .70), (b * 3.01, .035 * bright, ring * .35)], .7)
    y = bar + chime
    if rng is not None:
        felt = lp(rng.standard_normal(len(t)), 1300) * np.exp(-t / .006) * ramp(t, 0, .0015)
        y += .28 * hp(felt, 260)
    return y


def pad(dur, notes, level, opening, rng, partials=9, slope=1.25):
    """A held chord, like soft reeds. opening(t) is how far the tone has opened, in Hz."""
    t = secs(dur)
    fc = opening(t)
    y = np.zeros_like(t)
    for freq, amp in notes:
        for cents in (-4.5, 0.0, 5.0):
            drift = 2 ** (cents / 1200)
            wob = 0.0012 * np.sin(2 * np.pi * rng.uniform(3.6, 4.8) * t + rng.uniform(0, 6.28)) * ramp(t, .1, .7)
            phase = 2 * np.pi * np.cumsum(freq * drift * (1 + wob)) / SR
            for n in range(1, partials + 1):
                if n == 7 or freq * n > 9000:      # the 7th overtone of D is a C: left out
                    continue
                y += (amp / n ** slope) / np.sqrt(1 + (freq * n / fc) ** 4) * \
                    np.sin(n * phase + rng.uniform(0, 6.28))
    return y * level(t)


# ------------------------------------------------------------------------- the cues
# Each returns the sound and the moment inside it, in seconds, that meets the picture.

def cue_tap(rng):
    t = secs(.09)
    y = strike(.09, [(760, .8, .020), (1210, .8, .015), (1930, .35, .010)], 1.6)
    y += .10 * lp(rng.standard_normal(len(t)), 2600) * np.exp(-t / .003) * ramp(t, 0, .001)
    return hp(y, 320), 0


def cue_crouch(rng):
    d = .40
    y = strike(d, [(149, .55, .13), (206, .8, .12), (294, 1, .10), (424, .8, .08), (608, .45, .055), (870, .18, .035)], 2.5)
    flex = np.zeros_like(y)
    for at in np.sort(rng.uniform(.015, .15, 9)):
        place(flex, puff(.012, rng.uniform(900, 2400), .35, .001, .0028, rng), at, rng.uniform(.3, 1))
    return room(hp(y + .035 * flex, 135, 2), .35), 0


KNOCK = [(178, .45, .130), (243, .75, .120), (337, 1, .105), (474, 1, .088),
         (663, .80, .066), (918, .50, .048), (1290, .22, .032)]


def cue_knock(rng, k):
    d = .36
    y = lp(strike(d, scaled(KNOCK, k, rng, .012), 1.9), 2000)      # muffled: it is inside
    t = secs(d)
    y += .07 * lp(rng.standard_normal(len(t)), 700) * np.exp(-t / .016) * ramp(t, 0, .002)
    paper = np.zeros_like(y)
    place(paper, puff(.05, 2700, .45, .002, .011, rng), .0025)
    return room(hp(y + .016 * paper, 140, 2), .42), 0


def cue_breath(rng):
    top, d = .70, .80

    def shape(t, f):
        u = min(t / top, 1)
        c = 430 * (1650 / 430) ** u
        body = bell_curve(f, c, .50)
        lip = .34 * u * bell_curve(f, c * 2.45, .42)
        tone = u * (bell_curve(f, NOTE["D5"], .035) + bell_curve(f, NOTE["G5"], .035)) * .9
        return body + lip + tone

    t = secs(d)
    y = air(d, shape, rng) * (.02 + .98 * np.clip(t / top, 0, 1) ** 1.9) * ramp(t, 0, .06) * (1 - ramp(t, top, top + .055))
    y = y * rough(d, 7, .10, rng)
    return room(hp(y, 260), .20) * (1 - ramp(t, top + .03, d)), top


def cue_freeze(rng):
    d = .32
    t = secs(d)
    y = np.zeros_like(t)
    for f, a in ((NOTE["D7"], .8), (NOTE["G7"], 1), (NOTE["A7"], .7), (NOTE["D7"] * 2, .45), (NOTE["G7"] * 2, .2)):
        for off in (-1.7, 2.1):
            y += a * np.sin(2 * np.pi * (f + off) * t + rng.uniform(0, 6.28)) * (1 + .3 * np.sin(2 * np.pi * rng.uniform(5, 9) * t + rng.uniform(0, 6)))
    y += .45 * air(d, lambda _t, f: bell_curve(f, 6500, .4), rng)
    return y * ramp(t, 0, .035) * (1 - ramp(t, .12, d)), 0


def cue_pop(rng):
    d = .44
    t = secs(d)
    sweep = 360 + 470 * (1 - np.exp(-t / .009))
    cork = np.sin(2 * np.pi * np.cumsum(sweep) / SR) * np.exp(-t / .017) * ramp(t, 0, .0016)
    crack = puff(d, 1500, .75, .0012, .0085, rng)
    breath = puff(d, 520, .50, .005, .060, rng)
    satin = puff(d, 3600, .75, .008, .095, rng) * rough(d, 42, .42, rng)
    y = 1.0 * cork + .20 * crack + .15 * breath + .15 * lp(satin, 7500)
    return room(hp(y, 235, 2), .34), 0


def cue_whoosh(rng):
    d, peak = .74, .13

    def shape(t, f):
        up = min(t / peak, 1)
        down = max(0, (t - peak) / (d - peak))
        c = 520 * (1500 / 520) ** up * (560 / 1500) ** down
        return bell_curve(f, c, .55) + .22 * (1 - down) ** 2 * bell_curve(f, c * 2.6, .5)

    t = secs(d)
    turn = np.cumsum(7.2 - 3.6 * t / d) / SR                       # the lid tumbling away
    env = ramp(t, 0, peak) * np.exp(-np.maximum(t - peak, 0) / .20) * (1 + .42 * np.cos(2 * np.pi * (turn - 7.2 * peak * .97)))
    return room(hp(air(d, shape, rng) * env, 240), .22) * (1 - ramp(t, .52, d)), peak


def cue_rustle(rng):
    d = 1.95
    t = secs(d)
    beds = [puff(d, c, .30, .001, 1e9, rng) for c in (1500, 2100, 2900, 3900, 5200, 6900)]
    y = np.zeros_like(t)
    at = .004
    while at < d - .02:
        rate = 330 * np.exp(-at / .30) + 95 * np.exp(-at / .80)
        n = int(rng.uniform(.0012, .0065) * SR)
        i = int(at * SR)
        k = np.arange(min(n * 4, len(t) - i)) / n
        g = np.exp(-k * 1.6) * np.minimum(k * 5, 1)
        size = min(rng.pareto(2.2) + .25, 3.2) * (.35 + .65 * np.exp(-at / .75))
        bed = beds[int(rng.choice(6, p=[.10, .20, .26, .22, .14, .08]))]
        y[i:i + len(k)] += size * g * np.roll(bed, int(rng.integers(len(bed))))[i:i + len(k)]
        at += rng.exponential(1 / rate)
    flutter = np.zeros_like(t)                                       # a few larger curls turning over
    for s in np.sort(rng.uniform(.10, 1.45, 11)):
        w = .5 - .5 * np.cos(2 * np.pi * secs(.085) / .085)
        for j in range(3):
            place(flutter, w * puff(.085, rng.uniform(1500, 2600), .5, .02, 1, rng), s + j * rng.uniform(.055, .08), .5 * .72 ** j * np.exp(-s / 1.2))
    y = lp(y + .55 * flutter, 6200) * ramp(t, 0, .003) * (1 - ramp(t, 1.1, d))
    return room(hp(y, 700), .22), 0


PAT = [(168, .45, .095), (229, .8, .090), (327, 1, .075), (461, .9, .058), (702, .50, .038), (1010, .2, .025)]


def cue_pat(rng, k, bounce):
    d = .36

    def hit(gain, soft):
        t = secs(.2)
        y = strike(.2, scaled(PAT, k, rng, .02), soft)
        y += .16 * lp(rng.standard_normal(len(t)), 850) * np.exp(-t / .020) * ramp(t, 0, .003)
        return gain * (y + .035 * puff(.2, 1200, .7, .006, .038, rng))

    y = np.zeros(int(d * SR))
    place(y, hit(1, 2.1), 0)
    place(y, hit(.20, 3.6), bounce)
    return room(hp(y, 140, 2), .34), 0


def cue_swell(rng):
    top, d = 1.02, 1.22
    t = secs(d)
    u = np.clip(t / top, 0, 1)
    y = pad(d, [(NOTE["G3"], .7), (NOTE["D4"], 1), (NOTE["G4"], .75), (NOTE["A4"], .8), (NOTE["D5"], .5)],
            lambda x: np.clip(x / top, 0, 1) ** 1.7, lambda x: 380 * (3000 / 380) ** np.clip(x / top, 0, 1), rng)
    wind = air(d, lambda s, f: bell_curve(f, 700 * 3.1 ** min(s / top, 1), .6), rng) * u ** 2.2
    y = (y + 1.6 * wind) * ramp(t, 0, .08) * (1 - ramp(t, top, top + .17))
    return room(hp(y, 160), .16, "warm") * (1 - ramp(t, top + .08, d)), top


def cue_land(rng):
    d = 2.1
    t = secs(d)
    thud = strike(d, [(147, .75, .150), (189, .90, .135), (256, 1.0, .110), (361, .85, .085),
                      (524, .60, .060), (762, .34, .040), (1120, .14, .025)], 2.4)
    thud += .22 * lp(rng.standard_normal(len(t)), 620) * np.exp(-t / .026) * ramp(t, 0, .002)
    chord = np.zeros_like(t)
    for i, (n, g) in enumerate((("G3", .62), ("D4", .62), ("A4", .60), ("D5", .30))):
        place(chord, mallet(NOTE[n], d, 1.75, .75, rng if i == 0 else None), .004 + .011 * i, g)
    held = pad(d, [(NOTE["G3"], 1), (NOTE["D4"], .9), (NOTE["A4"], .8)],
               lambda x: ramp(x, 0, .05) * np.exp(-x / .62), lambda x: 500 + 900 * np.exp(-x / .4), rng)
    y = .95 * thud + .50 * chord + .075 * held
    return room(hp(y, 135, 2), .20, "warm") * (1 - ramp(t, 1.15, d)), 0


HOLLOW = [(318, .8, .050), (547, 1, .045), (905, .7, .032), (1480, .35, .022)]       # a vinyl frame is a box inside


def cue_slide(rng):
    d = .86

    def shape(t, f):
        c = 470 + 190 * t / d
        return bell_curve(f, c, .40) + .42 * bell_curve(f, c * 2.3, .42) + .20 * bell_curve(f, 2900, .60)

    t = secs(d)
    speed = np.sin(np.pi * np.clip(t / .82, 0, 1) ** .85) ** 1.15
    y = air(d, shape, rng) * speed * rough(d, 30, .22, rng) * rough(d, 5, .10, rng)
    y = .55 * y + .022 * conv(y, strike(.09, HOLLOW, .8))[:len(t)]
    return room(hp(y, 210), .24), 0


SEAT = [(182, .45, .100), (267, .8, .090), (402, 1, .072), (612, .85, .052), (934, .50, .036), (1490, .20, .020)]


def cue_seat(rng):
    d = .36
    t = secs(d)
    y = strike(d, SEAT, 1.8)
    place(y, strike(.2, scaled(SEAT, 1.07), 1.6), .010, .55)
    place(y, strike(.2, scaled(SEAT, .96), 2.8), .098, .14)
    y += .12 * lp(rng.standard_normal(len(t)), 1300) * np.exp(-t / .013) * ramp(t, 0, .0015)
    y += .030 * puff(d, 720, .5, .010, .045, rng)
    return room(hp(y, 145, 2), .34), 0


def cue_unlatch(rng):
    d = .32
    y = np.zeros(int(d * SR))
    for at, g, k in ((0, 1, 1), (.034, .55, 1.06)):
        place(y, strike(.1, [(1360 * k, .5, .022), (2140 * k, .35, .018), (3080 * k, .15, .014)], .9), at, g * .55)
        sl = secs(.07)
        place(y, puff(.07, 1750, .45, .012, 1, rng) * np.sin(np.pi * sl / .07), at + .012, g * .045)
        place(y, strike(.12, [(430 * k, .7, .040), (655 * k, .8, .034), (1090 * k, .6, .028), (1770 * k, .3, .020)], 1.6), at + .082, g)
    return room(hp(y, 270), .34), .082


def cue_tilt(rng):
    rest, d = .95, 1.32

    def shape(t, f):
        c = 640 * (330 / 640) ** min(t / rest, 1)
        return bell_curve(f, c, .48) + .22 * bell_curve(f, c * 2.7, .45)

    t = secs(d)
    move = np.clip(t / .74, 0, 1) ** 1.9 * (1 - ramp(t, .74, .98))
    y = air(d, shape, rng) * move * rough(d, 14, .16, rng)
    creak = rub(d, lambda s: 24 + 20 * s, lambda s: np.sin(np.pi * min(s / .62, 1)) ** 2,
                [(415, 1, .045), (640, .7, .035), (985, .35, .022)], rng)
    y += .035 * lp(creak, 1500)
    stop = scaled(SEAT, .84)
    place(y, strike(.3, stop, 3.0), rest, .62)
    place(y, strike(.2, stop, 3.6), rest + .115, .24)
    return room(hp(y, 145, 2), .30), rest


def cue_glass(rng, note, layer):
    d = .88
    t = secs(d)
    f = NOTE[note]
    modes = [(f, 1, .95), (f * 1.0011, .45, .80), (f * 2.32, .60, .56), (f * 4.25, .30, .32), (f * 6.63, .10, .17)]
    y = strike(d, modes, .55)
    y += .05 * puff(d, 1500, .6, .0015, .005, rng)                    # the fingertip
    if layer == 2:                                                    # thin, bright sheet
        y = .8 * y + .20 * strike(d, [(f * 4, .5, .50), (f * 5.98, .22, .34)], .35) + .018 * puff(d, 6000, .35, .012, .16, rng)
    if layer == 3:                                                    # a hollow gap
        y = .85 * y + .10 * puff(d, f, .10, .030, .17, rng)
    if layer == 4:                                                    # the full pane
        y += .35 * strike(d, [(f / 2, 1, .50)], 3.2)
    return room(hp(y, 300), .22, "warm") * (1 - ramp(t, .42, d)), 0


def cue_lock_open(rng):
    d = .46
    t = secs(d)
    y = np.zeros_like(t)
    for at, g in ((0, 1), (.038, .6)):
        place(y, strike(.08, [(720, .6, .026), (1310, .6, .020), (2240, .25, .014)], 1.3), at, .8 * g)
    strain = rub(d, lambda s: 55 + 120 * s, lambda s: .25 + .75 * min(s / .38, 1) ** 1.5,
                 [(690, .9, .020), (1180, 1, .016), (1960, .5, .011)], rng)
    hiss = air(d, lambda s, f: bell_curve(f, 1100 + 900 * s / d, .40), rng)
    y += (.55 * strain + .38 * hiss * np.clip(t / .38, 0, 1) ** 1.3) * ramp(t, .015, .06) * (1 - ramp(t, .385, .44))
    return room(hp(lp(y, 4200), 270), .28), 0


def cue_lock_snap(rng):
    d = .40
    y = np.zeros(int(d * SR))
    metal = [(1190, .50, .055), (1885, .40, .048), (2870, .26, .040), (4310, .10, .028)]
    body = [(212, .40, .095), (324, .80, .085), (508, 1.0, .066), (792, .85, .048)]

    def clack(k):
        s = strike(.25, scaled(body, k), 1.2) + .75 * strike(.25, scaled(metal, k), .75)
        n = secs(.25)
        return s + .10 * lp(rng.standard_normal(len(n)), 3800) * np.exp(-n / .0028) * ramp(n, 0, .0006)

    place(y, strike(.06, [(1480, .7, .016), (2390, .5, .012)], .8), 0, .42)       # the cam goes over
    place(y, clack(1.0), .017)                                                    # and home
    place(y, clack(.93), .017 + .046, .50)                                        # the second lock
    return room(hp(y, 160, 2), .36), .017


def cue_seal(rng):
    d, seat = .38, .185

    def shape(t, f):
        c = 980 * (340 / 980) ** min(t / seat, 1)
        return bell_curve(f, c, .55)

    t = secs(d)
    press = np.sin(np.pi * np.clip(t / .215, 0, 1) ** .8) ** 1.2
    y = 1.0 * air(d, shape, rng) * press
    f = 236 - 58 * ramp(t, .02, .20)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y += .085 * (np.sin(ph) + .55 * np.sin(2 * ph) + .28 * np.sin(3 * ph)) * press ** 1.5
    place(y, strike(.18, [(166, .5, .085), (233, 1, .075), (338, .9, .060), (497, .55, .042)], 3.6), seat - .004, .26)
    return room(hp(y, 140, 2), .28), seat


def cue_grid(rng):
    d, end = 1.0, .60
    t = secs(d)
    y = np.zeros_like(t)
    scale = ["D6", "E6", "G6", "A6", "B6", "D7", "E7", "G7"]
    for i in range(15):
        u = i / 14
        f = NOTE[scale[int(np.clip(round(u * 7 + rng.uniform(-.8, .8)), 0, 7))]]
        g = (.35 + .65 * np.sin(np.pi * u)) * rng.uniform(.5, 1) * (1000 / f) ** .5
        place(y, chime(.45, [(f, 1, .30), (f * 2.01, .22, .16)], .003), u * end * .96 + rng.uniform(0, .02), .17 * g)
    sheen = air(d, lambda s, f: bell_curve(f, 3600 * (7600 / 3600) ** min(s / end, 1), .32), rng)
    y += .10 * sheen * np.sin(np.pi * np.clip(t / .70, 0, 1)) ** 1.5
    place(y, strike(.30, [(NOTE["D6"], 1, .22), (NOTE["D6"] * 2.32, .3, .12)], .6), end, .20)
    return room(hp(y, 700), .22, "warm") * (1 - ramp(t, .66, d)), end


def cue_keyfly(rng):
    land, d = .62, .66
    t = secs(d)
    y = np.zeros_like(t)
    jingle = [(2640, 1, .16), (3980, .6, .13), (5310, .35, .10), (6900, .12, .07)]
    place(y, strike(.3, jingle, .35), 0, .13)
    place(y, strike(.2, [(880, 1, .030), (1420, .6, .022)], 1.5), 0, .35)
    place(y, chime(.4, [(NOTE["D7"], 1, .30), (NOTE["G7"], .5, .22)], .015), .15, .10)
    go = np.clip((t - .20) / (land - .20), 0, 1)
    fly = air(d, lambda s, f: bell_curve(f, 850 * 3.4 ** np.clip((s - .2) / .42, 0, 1), .38), rng)
    y += 1.5 * fly * go ** 2.1 * (1 - ramp(t, land - .02, land + .025))
    return room(hp(y, 420), .20) * (1 - ramp(t, land, d)), land


def cue_key(rng, note, dur, damp):
    t = secs(dur)
    y = mallet(NOTE[note], dur, 1.75, 1.0, rng)
    return room(hp(y, 180), .16, "warm") * (1 - ramp(t, damp, dur)), 0


def cue_lights_down(rng):
    d = .56
    t = secs(d)
    wind = air(d, lambda s, f: bell_curve(f, 1500 * (240 / 1500) ** min(s / .46, 1), .55), rng)
    low = pad(d, [(NOTE["G3"], 1), (NOTE["D4"], .8), (NOTE["G4"], .4)], lambda x: np.ones_like(x),
              lambda x: 1500 * (200 / 1500) ** np.clip(x / .45, 0, 1), rng)
    y = (1.0 * wind + .10 * low) * ramp(t, 0, .07) * (1 - ramp(t, .12, .50)) ** 1.1
    return hp(y, 150), 0


def cue_turn(rng):
    click, d = .27, .60
    t = secs(d)
    y = np.zeros_like(t)
    strain = rub(d, lambda s: 38 + 150 * s, lambda s: np.clip((s - .03) / .22, 0, 1) ** 1.6 * (s < click - .012),
                 [(505, 1, .026), (860, .9, .020), (1420, .45, .013)], rng)
    y += .16 * strain
    body = [(146, .85, .150), (188, 1.0, .135), (268, 1.0, .110), (412, .95, .080), (693, .75, .052)]
    metal = [(985, .40, .060), (1575, .28, .052), (2460, .17, .044), (3890, .06, .03)]
    for late, g in ((0, 1), (.0035, .45), (.0072, .40)):               # three keys, one act
        place(y, strike(.33, scaled(body, 1 - late * 3), 1.1), click + late, g)
        place(y, strike(.33, scaled(metal, 1 + late * 5), .9), click + late, g * .8)
    snap = secs(.03)
    place(y, lp(rng.standard_normal(len(snap)), 2800) * np.exp(-snap / .004) * ramp(snap, 0, .0007), click, .16)
    return room(hp(y, 130, 2), .34) * (1 - ramp(t, .46, d)), click


def cue_seam(rng):
    top, d = .10, .13
    t = secs(d)
    y = air(d, lambda s, f: bell_curve(f, 650 * 5.5 ** min(s / top, 1), .55), rng)
    return hp(y * np.clip(t / top, 0, 1) ** 2 * (1 - ramp(t, top, d)), 300), top


def cue_unlock(rng):
    d = 2.45
    t = secs(d)
    # the first real bass note, with overtones a small speaker can carry
    glide = NOTE["C2"] * (1 + .22 * np.exp(-t / .016))
    ph = 2 * np.pi * np.cumsum(glide) / SR
    raw = np.sin(ph) * (.25 + .75 * np.exp(-t / .55))
    warm = np.tanh(2.4 * (raw + .16)) - np.tanh(2.4 * .16)
    bass = (.80 * np.sin(ph) + .42 * lp(warm, 520)) * np.exp(-t / .72) * ramp(t, 0, .009)
    bass += .32 * np.sin(2 * ph) * np.exp(-t / .60) * ramp(t, 0, .012)
    # the note the three keys were asking for
    high = mallet(NOTE["C5"], d, 2.0, 1.15, rng)
    high += .30 * strike(d, [(NOTE["C6"], 1, 1.7), (NOTE["C7"], .28, .9)], .7)
    # the chord opening under it
    chord = pad(d, [(NOTE["C3"], .75), (NOTE["G3"], .85), (NOTE["C4"], .8), (NOTE["E4"], .95), (NOTE["G4"], .42), (NOTE["C5"], .60), (NOTE["E5"], .30)],
                lambda x: ramp(x, 0, .05) * (.45 + .55 * ramp(x, .02, .55)) * np.exp(-np.maximum(x - .5, 0) / .75),
                lambda x: 480 + 2900 * ramp(x, 0, .58) * np.exp(-np.maximum(x - .6, 0) / .7), rng)
    after = np.zeros_like(t)
    for at, n, g in ((.0, "E4", .42), (.006, "G4", .24), (.19, "E5", .20), (.38, "G5", .15), (.60, "C6", .10)):
        place(after, mallet(NOTE[n], d, 1.5, .8), at, g)
    light = air(d, lambda s, f: bell_curve(f, 2300 * (900 / 2300) ** min(s / .8, 1), .85), rng) * ramp(t, 0, .014) * (.6 * np.exp(-t / .07) + .4 * np.exp(-t / .34))
    y = .56 * bass + 1.05 * high + .175 * chord + .80 * after + .90 * light
    return room(hp(y, 34), .24, "warm") * (1 - ramp(t, 1.35, d)), 0


def cue_shine(rng):
    d = .90
    t = secs(d)
    y = .10 * air(d, lambda s, f: bell_curve(f, 3000 * (8000 / 3000) ** min(s / .7, 1), .34), rng) * np.sin(np.pi * np.clip(t / .72, 0, 1)) ** 1.6
    for i, n in enumerate(("E6", "G6", "C7", "E6", "G6", "E7", "C7", "G7", "E7")):       # light passing over an edge
        at, g = .05 + .055 * i, np.sin(np.pi * (i + 1.2) / 10.5)
        place(y, chime(.40, [(NOTE[n], 1, .36), (NOTE[n] * 2.01, .12, .18)], .010), at + rng.uniform(0, .012), .11 * g * (1300 / NOTE[n]) ** .4)
    return room(hp(y, 800), .24, "warm") * (1 - ramp(t, .58, d)), .35


def cue_idle(rng):
    d = 2.6
    t = secs(d)
    y = np.zeros_like(t)
    for n, a in (("D5", .7), ("G5", 1), ("A5", .8), ("D6", .5), ("G6", .22)):
        for off in (-.55, .65):
            wob = 1 + .35 * np.sin(2 * np.pi * rng.uniform(.35, .8) * t + rng.uniform(0, 6.28))
            y += a * wob * np.sin(2 * np.pi * (NOTE[n] + off) * t + rng.uniform(0, 6.28))
    y *= .10
    y += .07 * air(d, lambda _s, f: bell_curve(f, 4800, .5), rng) * rough(d, 2, .25, rng)
    y *= ramp(t, 0, .8) * (1 - ramp(t, 1.3, d))
    for at, n in ((.50, "D7"), (.90, "A6"), (1.28, "G7"), (1.62, "D7")):
        place(y, chime(1.0, [(NOTE[n], 1, .7), (NOTE[n] * 2.01, .12, .3)], .020), at, .035)
    return room(hp(y, 380), .3, "warm") * (1 - ramp(t, 1.7, d)), 0


# Order in the file. "knock_2" and so on are other takes of the same cue.
CUES = [
    ("tap", cue_tap, ()), ("crouch", cue_crouch, ()),
    ("knock", cue_knock, (1.0,)), ("knock_2", cue_knock, (1.055,)), ("knock_3", cue_knock, (.955,)),
    ("breath", cue_breath, ()), ("freeze", cue_freeze, ()), ("pop", cue_pop, ()),
    ("whoosh", cue_whoosh, ()), ("rustle", cue_rustle, ()),
    ("pat", cue_pat, (1.0, .118)), ("pat_2", cue_pat, (1.09, .104)),
    ("pat_3", cue_pat, (.93, .131)), ("pat_4", cue_pat, (1.035, .111)),
    ("swell", cue_swell, ()), ("land", cue_land, ()),
    ("slide", cue_slide, ()), ("seat", cue_seat, ()), ("unlatch", cue_unlatch, ()), ("tilt", cue_tilt, ()),
    ("glass1", cue_glass, ("D5", 1)), ("glass2", cue_glass, ("E5", 2)),
    ("glass3", cue_glass, ("G5", 3)), ("glass4", cue_glass, ("A5", 4)),
    ("lock_open", cue_lock_open, ()), ("lock_snap", cue_lock_snap, ()),
    ("seal", cue_seal, ()), ("grid", cue_grid, ()), ("keyfly", cue_keyfly, ()),
    ("key1", cue_key, ("G4", 1.45, .75)), ("key2", cue_key, ("A4", 1.45, .75)), ("key3", cue_key, ("B4", .62, .30)),
    ("lights_down", cue_lights_down, ()), ("turn", cue_turn, ()), ("seam", cue_seam, ()),
    ("unlock", cue_unlock, ()), ("shine", cue_shine, ()), ("idle_shimmer", cue_idle, ()),
]


# ------------------------------------------------------------------------ measuring

def k_weight(x):
    """The ear-weighting of ITU-R BS.1770, worked out for 44.1 kHz."""
    m = 1 << int(np.ceil(np.log2(len(x) + SR)))
    z = np.exp(-2j * np.pi * np.fft.rfftfreq(m, 1 / SR) / SR)

    def shelf(f0, gain, q):
        k = np.tan(np.pi * f0 / SR)
        vh = 10 ** (gain / 20)
        vb = vh ** .4996667741545416
        a0 = 1 + k / q + k * k
        b = ((vh + vb * k / q + k * k) / a0, 2 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0)
        a = (1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0)
        return b, a

    def high(f0, q):
        k = np.tan(np.pi * f0 / SR)
        a0 = 1 + k / q + k * k
        return (1, -2, 1), (1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0)

    h = 1
    for b, a in (shelf(1681.974450955533, 3.999843853973347, .7071752369554196), high(38.13547087602444, .5003270373238773)):
        h = h * (b[0] + b[1] * z + b[2] * z * z) / (a[0] + a[1] * z + a[2] * z * z)
    return np.fft.irfft(np.fft.rfft(x, m) * h, m)[:len(x)]


def loudness(x):
    """The loudest 0.4 s, in LUFS. Short sounds are measured with silence around them."""
    w = int(.4 * SR)
    p = np.concatenate([[0], np.cumsum(k_weight(np.concatenate([np.zeros(w), x, np.zeros(w)])) ** 2)])
    return -.691 + 10 * np.log10(np.max(p[w::441] - p[:-w:441]) / w + 1e-20)


def true_peak(x):
    n = len(x)
    s = np.fft.rfft(x)
    up = np.fft.irfft(np.concatenate([s, np.zeros(3 * n // 2 + 1 + (n % 2))]), 4 * n) * 4
    return 20 * np.log10(np.max(np.abs(up)) + 1e-12)


def small_speaker(x):
    """Roughly what a phone's own speaker lets through."""
    return hp(x, 430, 2)


def base_name(name):
    head, _, tail = name.rpartition("_")
    return head if tail.isdigit() else name


# ------------------------------------------------------------------------- building

def build():
    pieces = []
    for name, make, args in CUES:
        rng = np.random.default_rng([SEED, zlib.crc32(name.encode())])
        y, hit = make(rng, *args)
        edge_in, edge_out = int(.0007 * SR), int(min(.02, len(y) / SR * .25) * SR)
        y[:edge_in] *= .5 - .5 * np.cos(np.pi * np.arange(edge_in) / edge_in)
        y[-edge_out:] *= .5 + .5 * np.cos(np.pi * (np.arange(edge_out) + 1) / edge_out)
        want = LOUDNESS[base_name(name)]
        y *= 10 ** ((want - loudness(y)) / 20)
        over = true_peak(y) - PEAK_CEILING
        if over > 0:
            print(f"note: {name} held {over:.1f} dB lower than asked, to keep its peak in bounds")
            y *= 10 ** (-over / 20)
        # quiet cues are stored louder and turned down on playback, which keeps them clean
        lift = float(np.clip(min(-20 - want, -6 - true_peak(y)), 0, 14))
        pieces.append((name, y * 10 ** (lift / 20), hit, 10 ** (-lift / 20)))
    table, chunks, at = {}, [np.zeros(int(LEAD * SR))], int(LEAD * SR)
    for name, y, hit, gain in pieces:
        table[name] = {"start": round(at / SR, 4), "duration": round(len(y) / SR, 4),
                       "gain": round(gain, 3), "hit": round(hit, 3)}
        gap = np.zeros(int(PAD * SR))
        chunks += [y, gap]
        at += len(y) + len(gap)
    return np.concatenate(chunks), table


def write_wav(path, x):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).round().astype("<i2").tobytes())


def write_json(path, table):
    rows = ",\n".join(f'  "{k}": {json.dumps(v)}' for k, v in table.items())
    Path(path).write_text("{\n" + rows + "\n}\n")


def encode(x, path):
    with tempfile.TemporaryDirectory() as tmp:
        write_wav(Path(tmp) / "s.wav", x)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(Path(tmp) / "s.wav"), "-map_metadata", "-1",
                        "-fflags", "+bitexact", "-flags:a", "+bitexact", "-c:a", "aac", "-b:a", BITRATE,
                        "-aac_coder", "fast", "-cutoff", "16000", "-ac", "1", "-movflags", "+faststart", str(path)], check=True)


def decode(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, "<f4").astype(float)


# The film, as the beat sheet times it: (seconds, cue, extra gain). Used to check that
# overlapping cues never add up to more than full scale.
def film():
    ev = [(0, "crouch", 1), (.25, "breath", 1)]
    for i, at in enumerate((.25, .47, .64, .77, .87, .935)):
        ev.append((at, ("knock", "knock_2", "knock_3")[i % 3], .62 + .076 * i))
    ev += [(.95, "freeze", 1), (1.10, "pop", 1), (1.10, "whoosh", 1), (1.10, "rustle", 1), (1.15, "swell", 1)]
    ev += [(1.50, "pat", 1), (1.56, "pat_2", .9), (1.62, "pat_3", .95), (1.68, "pat_4", .85), (2.24, "land", 1)]
    marks = {"open": 0.0}
    t = 5.0
    marks["feature: open"] = t
    ev += [(t + .05, "lock_open", .8), (t + .35, "slide", 1), (t + 1.15, "seat", 1), (t + 1.15, "keyfly", 1), (t + 1.77, "key1", 1)]
    t = 8.4
    marks["feature: tilt"] = t
    ev += [(t + .30, "unlatch", 1), (t + .55, "tilt", 1), (t + 1.5, "keyfly", 1), (t + 2.12, "key2", 1)]
    t = 12.2
    marks["feature: glass"] = t
    ev += [(t + .40 + .2 * i, f"glass{i + 1}", 1) for i in range(4)]
    ev += [(t + 1.4, "keyfly", 1), (t + 2.02, "key3", 1)]
    u = t + 2.02
    marks["unlock"] = u
    ev += [(u, "lights_down", 1), (u + .95, "turn", 1), (u + 1.26, "seam", 1), (u + 1.36, "unlock", 1), (u + 2.05, "shine", 1)]
    t = u + 5.4
    marks["lock, seal, grid"] = t
    ev += [(t + .02, "lock_open", 1), (t + .84, "lock_snap", 1), (t + 2.5, "slide", .7), (t + 3.0, "seal", 1), (t + 4.45, "grid", 1),
           (t + 6, "tap", 1), (t + 6.6, "idle_shimmer", 1)]
    return ev, marks, t + 10


def mix(x, table):
    ev, marks, length = film()
    out = np.zeros(int(length * SR))
    for at, name, g in ev:
        c = table[name]
        i = int(round(c["start"] * SR))
        place(out, x[i:i + int(c["duration"] * SR)], at, g * c["gain"])
    return out, marks


NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def pitches(x, count=4):
    """The strongest steady tones, as (Hz, note, cents away, dB below the strongest)."""
    n = 1 << 18
    s = np.abs(np.fft.rfft(x * np.hanning(len(x)), n))
    f = np.fft.rfftfreq(n, 1 / SR)
    found = []
    s[f < 40] = 0
    top = s.max()
    while len(found) < count:
        i = int(np.argmax(s))
        midi = 69 + 12 * np.log2(f[i] / 440)
        k = int(round(midi))
        found.append((f[i], f"{NAMES[k % 12]}{k // 12 - 1}", 100 * (midi - k), 20 * np.log10(s[i] / top)))
        s[(f > f[i] * .965) & (f < f[i] * 1.036)] = 0
    return found


def share_of_c(x):
    """How much of the sound sits on any C (within 25 cents), in dB below the whole."""
    n = 1 << 18
    s = np.abs(np.fft.rfft(x * np.hanning(len(x)), n)) ** 2
    f = np.fft.rfftfreq(n, 1 / SR)
    away = np.abs((12 * np.log2(np.maximum(f, 1) / 261.626) + 6) % 12 - 6)
    band = (f > 100) & (f < 5000)
    return 10 * np.log10(s[band & (away < .25)].sum() / s[band].sum() + 1e-12)


def check(folder):
    path = Path(folder) / "sprite.m4a"
    table = json.loads((Path(folder) / "sprite.json").read_text())
    x = decode(path)
    print(f"{path.stat().st_size / 1000:.1f} KB, {len(x) / SR:.2f} s, true peak of the whole file {true_peak(x):.1f} dB")
    names = list(table)
    ok = True
    print(f"{'cue':13}{'start':>8}{'long':>7}{'onset':>8}{'peak':>7}{'LUFS':>7}{'phone':>7}{'<110Hz':>8}{'gap':>7}{'edge':>7}")
    db = lambda v: 20 * np.log10(np.max(np.abs(v)) + 1e-9)
    got = {}
    for i, name in enumerate(names):
        c = table[name]
        a, b = int(round(c["start"] * SR)), int(round((c["start"] + c["duration"]) * SR))
        seg = x[a:b] * c["gain"]
        end = int(round(table[names[i + 1]]["start"] * SR)) if i + 1 < len(names) else len(x)
        gap = x[b + int(.024 * SR):end - int(.024 * SR)]
        first = np.argmax(np.abs(seg) > .05 * np.max(np.abs(seg))) / SR
        spec = np.abs(np.fft.rfft(seg)) ** 2
        f = np.fft.rfftfreq(len(seg), 1 / SR)
        low = 10 * np.log10(spec[f < 110].sum() / spec.sum() + 1e-12)
        edge = max(db(x[a:a + 8]), db(x[b - 8:b])) - db(x[a:b])
        got[name] = (loudness(seg), loudness(small_speaker(seg)))
        flag = ""
        if db(gap) > -55 or edge > -30 or (name != "unlock" and low > -20):
            flag, ok = "  <-- look", False
        print(f"{name:13}{c['start']:8.3f}{c['duration']:7.2f}{first * 1000:6.0f}ms{true_peak(seg):7.1f}{got[name][0]:7.1f}"
              f"{got[name][1]:7.1f}{low:8.1f}{db(gap):7.0f}{edge:7.0f}{flag}")
    print("\ntuned cues: strongest tones, and how much of the sound is a C")
    for name in ("land", "glass1", "glass2", "glass3", "glass4", "key1", "key2", "key3", "unlock"):
        c = table[name]
        i = int(round(c["start"] * SR))
        seg = x[i + int(.02 * SR):i + int(c["duration"] * SR)]
        tones = ", ".join(f"{n} {f:.1f} Hz ({ct:+.0f}c, {d:.0f} dB)" for f, n, ct, d in pitches(seg))
        c_db = share_of_c(seg)
        print(f"{name:8} C {c_db:6.1f} dB | {tones}")
        if (name == "unlock") != (c_db > -18):
            ok = False
    order = sorted(got, key=lambda n: got[n][0])
    print("quietest", order[0], "loudest", order[-1], "| on a phone speaker:",
          min(got, key=lambda n: got[n][1]), "/", max(got, key=lambda n: got[n][1]))
    m, _ = mix(x, table)
    print(f"the film mixed as the beat sheet times it: true peak {true_peak(m):.1f} dB")
    print("PASS" if ok and true_peak(x) < -1 and true_peak(m) < -1 else "CHECK THE LINES ABOVE")
    return ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--wav", metavar="DIR")
    ap.add_argument("--out", default=str(OUT))
    a = ap.parse_args()
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is needed to write the sound file")
    out = Path(a.out)
    if not a.check:
        x, table = build()
        out.mkdir(parents=True, exist_ok=True)
        encode(x, out / "sprite.m4a")
        write_json(out / "sprite.json", table)
        if a.wav:
            w = Path(a.wav)
            w.mkdir(parents=True, exist_ok=True)
            y = decode(out / "sprite.m4a")
            for n, c in table.items():
                i = int(round(c["start"] * SR))
                write_wav(w / f"{n}.wav", y[i:i + int(c["duration"] * SR)] * c["gain"])
            write_wav(w / "_film.wav", mix(y, table)[0])
    check(out)


if __name__ == "__main__":
    main()
