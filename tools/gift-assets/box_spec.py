"""Every measurement of the gift box, in one place.

Units are scene units, chosen by eye. They are not product dimensions.
Axes here: X right, Y away from the customer, Z up (the exporter turns this
into X right, Y up, Z toward the customer).
"""

# ---------------------------------------------------------------- box
BOX_W = 0.82            # body, outside, left to right
BOX_D = 0.82            # body, outside, front to back
BOX_H = 0.62            # floor to the top of the lid
BOARD = 0.012           # board thickness of the walls
HINGE_Z = 0.0062        # wall hinges sit this far up, so a fallen wall and its ribbon clear the floor
CORNER_R = 0.0065       # rounding of the upright corners
EDGE_R = 0.0032         # rounding of the top edge of a wall
FOOT_R = 0.0004         # rounding where the walls meet the foot, kept tight so no slot shows
FOOT_H = 0.0060         # the foot under the floor: the walls stand on it, and a fallen wall clears it
FLOOR_TOP = HINGE_Z + BOARD

LID_OVER = 0.0225       # how far the lid stands out past the body, each side
LID_BOARD = 0.0135      # board thickness of the lid
LID_SKIRT = 0.136       # height of the lid's sides
LID_EDGE_R = 0.0062     # rounding of the lid's top edge
LID_CUT = 0.0034        # height of raw board showing along the lid's lower edge
LID_CUT_IN = 0.0015     # and how far that band leans in
LID_CORNER_R = 0.0085   # rounding of the lid's upright corners
WALL_TOP = BOX_H - LID_BOARD - 0.0055

TURN_IN = 0.030         # paper turned over the top edge to the inside, beside the pale liner
FLAP_W = 0.034          # width of the paper turned round each corner
FLAP_T = 0.0014         # thickness of that extra paper
LINER_T = 0.0016        # thickness of the lining glued inside
LINER_R = 0.0070        # rounding of the lining's corners
SCORE_Z = 0.020         # the pressed fold line above each hinge

# ---------------------------------------------------------------- ribbon
RIB_W = 0.112           # ribbon width
RIB_EDGE = 0.0012       # thickness at the ribbon's edge
RIB_CROWN = 0.0022      # extra height along the middle
RIB_T = 0.0021          # thickness of the free ribbon in the bow
CREASE = 0.0045         # depth of the pull lines that fan out of the knot
WAVE = 0.0030           # slow unevenness of the free ribbon
RIB_TUCK = 0.030        # how far the ribbon turns inside a wall or the lid

# ---------------------------------------------------------------- bow
KNOT_Z = 0.044          # middle of the knot above the lid
KNOT_HALF = 0.036       # half the knot's width
KNOT_R = 0.034          # core of the knot

# Each loop: length of ribbon, width, angles of the two strands where they leave
# the knot, how far it is gathered, how it is turned, and a random seed.
LOOPS = [
    dict(name="big_right", side=1, L=0.82, W=0.120, th0=0.08, th1=0.92, pinch=0.25, pleats=3.0,
         ph0=0.10, ph1=0.35, roll=0.46, yaw0=0.30, yaw1=-0.26, turn=0.10, lift=0.02, grav=1.5, seed=3,
         grid=(104, 13)),
    dict(name="big_left", side=-1, L=0.87, W=0.120, th0=0.14, th1=0.86, pinch=0.24, pleats=3.0,
         ph0=0.42, ph1=0.12, roll=0.40, yaw0=0.24, yaw1=-0.34, turn=0.02, lift=0.05, grav=1.8, seed=8,
         grid=(104, 13)),
    dict(name="small_right", side=1, L=0.50, W=0.104, th0=0.42, th1=1.36, pinch=0.30, pleats=2.0,
         ph0=0.30, ph1=0.05, roll=0.30, yaw0=0.18, yaw1=-0.30, turn=-0.62, lift=0.22, grav=0.8, seed=5,
         grid=(92, 11)),
    dict(name="small_left", side=-1, L=0.54, W=0.104, th0=0.36, th1=1.28, pinch=0.30, pleats=2.0,
         ph0=0.05, ph1=0.45, roll=0.34, yaw0=0.22, yaw1=-0.22, turn=-0.55, lift=0.16, grav=0.8, seed=11,
         grid=(92, 11)),
]

# Each tail: length, width, heading on the lid (0 = straight at the customer,
# positive = toward the right), height of the first arch, shape of the cut end,
# curl: where the end starts to roll up (0..1 along) and by how much (radians).
TAILS = [
    dict(name="tail_L", L=0.640, W=0.112, heading=-0.52, arch=0.036, wave=0.034, roll=0.35, grav=0.36, cut="v", cut_depth=0.045,
         bend=0.30, seed=21, curl=(.72, .95), grid=(84, 11)),
    dict(name="tail_R", L=0.530, W=0.112, heading=0.62, arch=0.040, wave=0.024, roll=-0.28, grav=0.34, cut="v", cut_depth=0.045,
         bend=-0.34, seed=34, curl=(.74, .22), grid=(84, 11)),
]

# ---------------------------------------------------------------- tag
TAG_W = 0.440
TAG_H = 0.275
TAG_T = 0.0046
TAG_R = 0.016
TAG_TILT = -8.0         # degrees, clockwise as the customer sees it
TAG_EYE = (0.204, 0.026)     # eyelet, from the card's top left corner; a little left of the middle, so the card hangs at TAG_TILT by its own weight
TAG_EYE_R = 0.0068
TAG_PIVOT = (0.046, 0.602)   # x and height where the string meets the ribbon
TAG_DROP = 0.052             # string length from there to the eyelet
STRING_R = 0.0017
TAG_PX = (1024, 640)
TAG_TEXT = "A gift for your home"

# ---------------------------------------------------------------- colour
NAVY = "#002d61"
NAVY_DEEP = "#00152f"
INK = "#0c2340"
BLUE = "#0164b4"
GREEN = "#8dc640"
PAPER = "#0b52ab"       # reads as the card's blue on the navy stage
PAPER_IN = "#0b3f86"     # the lining: a deeper tone of the same blue, so the opened box reads as one thing and white stands out in it
BOARD_EDGE = "#a3b0be"
CARD = "#fbfbf9"
STRING = "#f1ede2"

# ---------------------------------------------------------------- textures
LINEN_TILE = 0.180      # scene units covered by one linen tile
SATIN_TILE = 0.056      # scene units covered by one ribbon tile
# surface finish, shared with the page: (roughness, strength of the fine relief)
FINISH = dict(paper=(.62, .32), paper_in=(.80, .40), board=(.85, 0), ribbon=(.38, .20), tag_card=(.62, 0), tag_edge=(.62, 0), string=(.85, 0))
PAPER_ROUGH = 0.08      # how far the roughness swings between thread and gap
PAPER_TONE = 0.045      # and how far the colour does
SATIN = dict(sheen=.26, sheen_rough=.40, sheen_tint="#d9f59a", specular=.70, aniso=.72)
AO_PX = 1024
AO_REACH = 0.06
