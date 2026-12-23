"""Every measurement of the double-hung window model.

HOW TO USE REAL DIMENSIONS
--------------------------
All sizes below were taken by eye from photographs. They are not product
dimensions and must never be printed or shown to a customer.

When the real dimensions arrive, type them, in inches, into REAL_INCHES. Leave
anything you do not have as None. Start with the first three: width is needed
before any other entry is used, and depth tells the model how large the sash
profiles and the locks are next to the whole window. The parts that touch a
changed part move with it.

Then run build_window.py with --export --verify. It says so in plain words if
the numbers do not fit together, for example two sashes thicker than the frame.
After that run --bake. The finished window is always 0.80 wide in the scene. How
far each part may move is worked out at the bottom of this file and written into
the model itself, on its top node, so the page can read it from there.

Last, put the new window on the page. From the repository's first folder:
  sh tools/gift-assets/pack.sh build/raw tc-a681217105c4
  node tools/gift-assets/make-pictures.cjs tc-a681217105c4
The second line redraws every still picture. In js/stage/index.js, set STILL to
1.608 times the new height divided by the new width. Do not commit build/raw.
"""

REAL_INCHES = {
    "FRAME_W": None,           # outer width of the frame, side to side
    "FRAME_H": None,           # outer height of the frame
    "FRAME_DEPTH": None,       # room face to outside face
    "FACE_SIDE": None,         # frame face you see from the room, left and right
    "FACE_TOP": None,          # the same, across the top
    "FACE_BOTTOM": None,       # the same, across the bottom
    "SILL_LIP_H": None,        # bottom of the frame to the top of the sill's front lip
    "SASH_T": None,            # thickness of a sash
    "LOWER_SASH_H": None,      # height of the bottom sash
    "LOWER_STILE": None,       # bottom sash: side width, sash edge to glass
    "LOWER_TOP_RAIL": None,    # bottom sash: meeting rail height
    "LOWER_BOTTOM_RAIL": None, # bottom sash: bottom rail height
    "UPPER_SASH_H": None,      # height of the top sash
    "UPPER_STILE": None,       # top sash: side width, sash edge to glass
    "UPPER_TOP_RAIL": None,    # top sash: top rail height
    "UPPER_BOTTOM_RAIL": None, # top sash: bottom rail height
    "GLASS_T": None,           # thickness of one pane
    "GRID_W": None,            # face width of a grid bar
}

# ---------------------------------------------------------------------------
# WORKING UNIT: one thousandth of the frame's outer width.
# x runs left to right from 0 to 1000. y runs down from the top of the frame.
# w is depth, from the room face of the frame toward the outside.
# ---------------------------------------------------------------------------
FRAME_W = 1000.0
FRAME_H = 1530.0

# How the working unit lands in the 3D scene.
SCENE_WIDTH = 0.80             # width of the finished model in scene units
SCENE_FRONT_Z = 0.05           # where the room face sits in the scene

# ------------------------------------------------------------- master frame
FRAME_DEPTH = 212.0            # room face to the front of the outside casing
FACE_SIDE = 60.0
FACE_TOP = 53.0
FACE_BOTTOM = 60.0
FACE_RETURN = 21.5             # how far the room face turns back into the opening: just past the front
                               # edge of the sash, so no dark slot shows beside it
FACE_EDGE_R = 4.5              # rounding where the face turns
OUTER_EDGE_R = 4.0             # rounding on the frame's outer edges
SIDE_BAND = 60.0               # the outside edge is full width for this depth, then steps in once
SIDE_STEP = 7.0                # by this much
SIDE_STEP_R = 2.5

# Wide vinyl faces are never dead flat: extrusions bow by a hair. Only the way the light falls is
# changed, never the shape: the face leans this many degrees from its middle to each edge, and
# from its middle to each end.
CROWN_DEG = 6.0
CROWN_ENDS_DEG = 2.4

# Outside casing, stepping up from the flange
FLANGE_W = 20.0                # flat flange around the outside
FLANGE_AT = 176.0              # depth of the flange face
CASING_STEP_AT = 195.0         # first step of the casing
CASING_STEP_W = 12.0
CASING_RISE = 4.5              # second step, then one bevel up to the casing face
CASING_FACE_FROM = 55.0        # where the flat casing face begins
CASING_IN_SIDE = 102.0         # inner edge of the casing: sides
CASING_IN_TOP = 104.0          # top
CASING_IN_BOTTOM = 100.0       # bottom
CASING_EDGE_R = 4.0
STOP_AT = 173.0                # depth of the outside stop the top sash runs against

# Side tracks: (inward position, depth)
TRACK_1 = (21.5, 52.0)         # channel for the bottom sash: depth from, to
TRACK_2 = (110.0, 152.0)       # channel for the top sash
TRACK_FLOOR = (24.0, 40.0)     # how close the two channels are cut to the outer edge
RIDGE_1_TO = 60.0              # small ridge behind the first channel ends here
MID_SURFACE = 53.0             # plain surface between the tracks
PARTING_AT = (90.0, 97.0)      # ridge that keeps the two sashes apart
PARTING_SIDE = 84.0            # how far that ridge stands into the opening; from here back the
                               # frame steps in, so the top sash is a little narrower
PARTING_TOP = 84.0             # the same across the top
HEAD_SOFFIT = 50.0             # underside of the head, in front of the ridge
HEAD_POCKET = 74.0             # underside of the head, behind the ridge

# Stop blocks at the top of the first track
STOP_BLOCK_Y = (47.0, 226.0)
STOP_BLOCK_W = (22.5, 57.0)
STOP_BLOCK_IN = 60.8
# Covers over the lower part of the second track, cut on a slant at the top
COVER_W = (109.0, 154.0)
COVER_SHARE = 0.4045           # how far up the bottom sash's height the cover reaches
COVER_SLANT = 46.0             # drop across the cover
COVER_IN = 80.5
COVER_T = 5.0
TRACK_2_SIDE = 74.0            # plain surface beside the second channel; the cover stands proud of it

# Sill, heights measured up from the bottom of the frame
SILL_LIP_H = 118.0             # top of the front lip
SILL_FACE_AT = 3.0             # sill front sits just behind the frame face
SILL_LIP_BACK = 13.0
SILL_PAN_H = 89.0              # floor under the bottom sash, where the seal lies
TRACK_COVER_AT = 95.0          # outer sill track cover: front
TRACK_COVER_H = 122.0          # height at its front
TRACK_COVER_BACK_H = 111.0     # it slopes down toward the outside
SILL_NOSE_AT = 188.0
SILL_NOSE_H = 102.0

# ------------------------------------------------------------------- sashes
SASH_T = 72.0
SASH_SIDE_GAP = 1.4            # between a sash and the frame face, each side
SASH_EDGE_R = 2.8
SASH_BACK_STEP = 4.0           # the outer strip on the outside face sits lower
WELD_W = 1.6                   # half width of the fine line at each welded corner
WELD_D = 0.9                   # and its depth
FRAME_WELD_D = 1.3             # the same on the frame, where less light is lost in it

LOWER_FRONT_AT = 16.0          # depth of the bottom sash's room face
LOWER_SASH_H = 717.0           # these two follow the frame height unless given
LOWER_LIFT = 2.0               # clearance over the sill lip
LOWER_STILE = 89.0
LOWER_TOP_RAIL = 92.0
LOWER_BOTTOM_RAIL = 80.0

UPPER_FRONT_AT = 99.0          # the top sash runs one track further out
UPPER_SIDE_AT = 83.0           # its edges, in from the frame's outer edge
UPPER_TOP_AT = 83.0
UPPER_SASH_H = 693.0
MEETING_OVERLAP = 83.0         # height over which the two sashes overlap in the middle
UPPER_STILE = 94.0
UPPER_TOP_RAIL = 82.0
UPPER_BOTTOM_RAIL = 104.0
# Outside faces: width of the flat outer strip, up to the fine step
LOWER_STRIP = (41.0, 40.0, 36.0)   # sides, top, bottom
UPPER_STRIP = (48.0, 36.0, 56.0)

BEAD_ROOM = 22.0               # glazing bead width, room side
BEAD_OUT = 18.0                # glazing bead width, outside
BEAD_DROP = 13.2               # how far the bead falls to the glass
BEAD_STEP = (3.8, 2.4)         # one soft step where the bead meets the sash: width, depth

# -------------------------------------------------------------------- glass
GLASS_AT = 15.0                # room pane sits this far behind the sash face
GLASS_UNIT_T = 42.0            # both panes and the space between
GLASS_T = 5.5
GASKET_W = 2.0                 # dark line between vinyl and glass
GASKET_LIP = 2.4               # depth of the lip on each pane
SPACER_H = 10.0
CORNER_KEY = 17.0              # leg length of a spacer corner key

GRID_W = 30.0
GRID_T = 18.0
GRID_JOINT = 37.0              # square joint where the bars cross

# ------------------------------------------------------------ bottom sash
TILT_AXIS_BACK = 8.0           # tilt axis, behind the sash's room face
LIFT_RAIL_H = (26.0, 57.0)     # heights above the sash bottom
LIFT_RAIL_OUT = 22.0           # how far it stands out
LIFT_RAIL_PAST = 11.0          # how far it runs past the glass, each side
LIFT_RAIL_END = 22.0           # each end sweeps back to the sash over this length

# ----------------------------------------------------------------- hardware
LOCK_X = 200.0                 # distance of each lock from the centre
# Lock and keeper together make one low oval, split along its length by the gap between the sashes.
LOCK_HALF = (70.0, 40.0)       # half length, half depth of the whole oval
LOCK_CENTRE = 52.0             # its middle, behind the bottom sash's room face
LOCK_H = 12.6                  # height in the middle
LOCK_RIM_H = 2.4               # height of the upright rim
LOCK_CUT = 71.0                # the lock's half ends here, behind the sash's room face
LOCK_AXIS = 54.0               # cam axis, behind the sash's room face
LOCK_SCREW_X = 45.0            # screws, along the oval from its middle
LOCK_SCREW_AT = 45.0           # and behind the sash's room face
LEVER_REST_DEG = 50.0          # locked: handle points to the front and the centre
LEVER_OPEN_DEG = 108.0         # turn needed to open
CAM_REACH = 27.0               # hook that enters the keeper; it hides inside the lock when open
CAM_H = (1.2, 5.4)             # its underside and top, above the meeting rail
LOCK_SLOT = (25.0, 6.8)        # opening in the keeper for the hook: half width, height
KEEPER_FRONT_AT = 90.0
KEEPER_POCKET = 9.5            # depth of the pocket the hook enters
KEEPER_DROP = 4.0              # its foot, below the top of the meeting rail

LATCH_X = (78.0, 114.0)        # tilt release button on the meeting rail
LATCH_W = (10.0, 26.0)         # depth behind the sash's room face
LATCH_BOLT_X = 46.0            # bolt tip, inside the track
LATCH_SLIDE = 22.0             # travel that frees the sash

VENT_X = 131.0                 # vent latch centre on the top sash's side
VENT_SHARE = 0.5613            # its height on the sash, as a share from the top
VENT_H = 80.0
VENT_W = 16.0
VENT_T = 4.2                   # how far it stands off the sash

# --------------------------------------------------------------- bulb seal
SEAL_X = (64.0, 936.0)
SEAL_AT = 68.0                 # depth of its centre line, under the sash, close to the track cover
SEAL_W = 30.0                  # width of the bulb
SEAL_FOOT = (43.0, 88.5)       # its flat foot: depth from, to
SEAL_WALL = 4.6                # thickness of the bulb's wall, seen at its cut ends
SEAL_H = 42.0                  # relaxed height
SEAL_SQUASH_H = 30.4           # height with the sash closed on it

# ------------------------------------------------------------------ travel
OPEN_SHORT = 12.0              # the bottom sash stops this far under the stop blocks
UPPER_SHORT = 42.0             # the top sash stops this far above the sill
TILT_DEG = 45.0                # swing of the bottom sash
TILT_MAX_DEG = 50.0            # clear of the frame up to here

# ----------------------------------------------------------- shading atlas
AO_SIZE = 1024
AO_DISTANCE = 0.06             # scene units
AO_PADDING = 5                 # texels between islands
AO_FLOOR = 0.35                # white vinyl passes light on, so nothing on it goes darker than this


# ---------------------------------------------------------------------------
# Real dimensions, when given, replace the values above. Nothing to edit here.
# ---------------------------------------------------------------------------
def _apply_real():
    g = globals()
    given = {k: float(v) for k, v in REAL_INCHES.items() if v is not None}
    if not given:
        return
    if "FRAME_W" not in given:
        raise SystemExit("window_spec: fill in FRAME_W before the other real dimensions")
    eye = {k: g[k] for k in REAL_INCHES}

    # The yardstick is the frame's depth, so that locks, beads and bevels keep their true size on
    # a window of any width. Without a depth the proportions of the photographs are kept.
    if "FRAME_DEPTH" in given:
        per_inch = FRAME_DEPTH / given["FRAME_DEPTH"]
    else:
        per_inch = FRAME_W / given["FRAME_W"]
    for k, inches in given.items():
        g[k] = inches * per_inch
    if "FRAME_H" not in given:
        g["FRAME_H"] = eye["FRAME_H"] * FRAME_W / eye["FRAME_W"]
    if "SILL_LIP_H" not in given:
        g["SILL_LIP_H"] = eye["SILL_LIP_H"] + FACE_BOTTOM - eye["FACE_BOTTOM"]
    more = {k: g[k] - eye[k] for k in REAL_INCHES}

    def move(by, *names):
        for n in names:
            v = g[n]
            g[n] = tuple(x + by for x in v) if isinstance(v, tuple) else v + by

    # across
    side = more["FACE_SIDE"]
    move(side, "MID_SURFACE", "PARTING_SIDE", "TRACK_2_SIDE", "STOP_BLOCK_IN", "COVER_IN",
         "UPPER_SIDE_AT", "CASING_IN_SIDE", "LATCH_BOLT_X", "LATCH_X", "VENT_X")
    move(more["UPPER_STILE"] / 2, "VENT_X")
    g["TRACK_FLOOR"] = tuple(x * FACE_SIDE / eye["FACE_SIDE"] for x in TRACK_FLOOR)
    g["SEAL_X"] = (SEAL_X[0] + side, FRAME_W - SEAL_X[0] - side)
    g["LOCK_X"] = LOCK_X * FRAME_W / eye["FRAME_W"]
    # down
    move(more["FACE_TOP"], "HEAD_SOFFIT", "PARTING_TOP", "HEAD_POCKET", "UPPER_TOP_AT",
         "CASING_IN_TOP", "STOP_BLOCK_Y")
    move(more["SILL_LIP_H"], "SILL_PAN_H", "TRACK_COVER_H", "TRACK_COVER_BACK_H", "SILL_NOSE_H",
         "CASING_IN_BOTTOM")
    # back: a thicker bottom sash pushes everything behind it, a thicker top sash the outside stop
    thick = more["SASH_T"]
    move(thick, "PARTING_AT", "TRACK_2", "COVER_W", "UPPER_FRONT_AT", "TRACK_COVER_AT",
         "KEEPER_FRONT_AT", "GLASS_UNIT_T", "LOCK_CENTRE", "LOCK_CUT", "LOCK_AXIS", "LOCK_SCREW_AT",
         "SEAL_AT", "SEAL_FOOT")
    casing = eye["FRAME_DEPTH"] - STOP_AT
    move(2 * thick, "STOP_AT")
    if "FRAME_DEPTH" not in given:
        g["FRAME_DEPTH"] = eye["FRAME_DEPTH"] + 2 * thick
    left = (FRAME_DEPTH - STOP_AT) / casing
    if left < 0.45:
        raise SystemExit("window_spec: two sashes of this thickness do not fit in this frame depth")
    old_stop = STOP_AT - 2 * thick
    for n in ("FLANGE_AT", "CASING_STEP_AT", "SILL_NOSE_AT"):
        g[n] = STOP_AT + (g[n] - old_stop) * left
    # on the sashes
    g["LOWER_STRIP"] = (LOWER_STRIP[0] + more["LOWER_STILE"], LOWER_STRIP[1] + more["LOWER_TOP_RAIL"],
                        LOWER_STRIP[2] + more["LOWER_BOTTOM_RAIL"])
    g["UPPER_STRIP"] = (UPPER_STRIP[0] + more["UPPER_STILE"], UPPER_STRIP[1] + more["UPPER_TOP_RAIL"],
                        UPPER_STRIP[2] + more["UPPER_BOTTOM_RAIL"])
    grown = (LOWER_BOTTOM_RAIL - BEAD_ROOM) / (eye["LOWER_BOTTOM_RAIL"] - BEAD_ROOM)
    g["LIFT_RAIL_H"] = tuple(x * grown for x in LIFT_RAIL_H)
    move(more["GRID_W"], "GRID_JOINT")
    if min(LOWER_STRIP + UPPER_STRIP) < 8 or grown < 0.7 or GRID_W < 21 or FACE_SIDE < 38:
        raise SystemExit("window_spec: a face, stile, rail or grid bar is too slim for the shapes on it")

    # The sashes overlap in the middle as far as both meeting rails allow. Heights that were not
    # given are fitted between the head and the sill.
    g["MEETING_OVERLAP"] = min(LOWER_TOP_RAIL - 9.0, UPPER_BOTTOM_RAIL - 21.0)
    both = FRAME_H - SILL_LIP_H - LOWER_LIFT - UPPER_TOP_AT + MEETING_OVERLAP
    if "LOWER_SASH_H" in given and "UPPER_SASH_H" not in given:
        g["UPPER_SASH_H"] = both - LOWER_SASH_H
    elif "UPPER_SASH_H" in given and "LOWER_SASH_H" not in given:
        g["LOWER_SASH_H"] = both - UPPER_SASH_H
    elif "LOWER_SASH_H" not in given:
        share = LOWER_SASH_H / (LOWER_SASH_H + UPPER_SASH_H)
        g["LOWER_SASH_H"], g["UPPER_SASH_H"] = both * share, both * (1 - share)


_apply_real()

SCALE = SCENE_WIDTH / FRAME_W

SASH_X0 = FACE_SIDE + SASH_SIDE_GAP
LOWER_BOTTOM_Y = FRAME_H - SILL_LIP_H - LOWER_LIFT
LOWER_TOP_Y = LOWER_BOTTOM_Y - LOWER_SASH_H
UPPER_BOTTOM_Y = UPPER_TOP_AT + UPPER_SASH_H
COVER_TOP = LOWER_BOTTOM_Y - COVER_SHARE * LOWER_SASH_H
KEEPER_BOTTOM_Y = LOWER_TOP_Y + KEEPER_DROP
VENT_Y = (UPPER_TOP_AT + VENT_SHARE * UPPER_SASH_H - VENT_H / 2,
          UPPER_TOP_AT + VENT_SHARE * UPPER_SASH_H + VENT_H / 2)
OPEN_TRAVEL = LOWER_TOP_Y - STOP_BLOCK_Y[1] - OPEN_SHORT          # bottom sash, up
UPPER_TRAVEL = FRAME_H - TRACK_COVER_H - UPPER_BOTTOM_Y - UPPER_SHORT   # top sash, down

# What the page needs to know to move the parts, in scene units and radians. It travels inside the
# model as extra data on the top node.
LIMITS = {
    "openTravel": OPEN_TRAVEL * SCALE,                    # bottom sash, up
    "upperTravel": UPPER_TRAVEL * SCALE,                  # top sash, down
    "leverOpen": LEVER_OPEN_DEG * 3.141592653589793 / 180,  # left lever turns by minus this, right by plus
    "latchSlide": LATCH_SLIDE * SCALE,                    # tilt releases, toward the centre
    "tiltMax": TILT_MAX_DEG * 3.141592653589793 / 180,    # bottom sash, top toward the room
}
