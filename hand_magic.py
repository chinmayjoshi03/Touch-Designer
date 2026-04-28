"""
Hand Magic ✨ — TouchDesigner-style elastic strings between two hands
Uses MediaPipe HandLandmarker + OpenCV. Requires two hands visible.

Controls:
  1-5  : Switch string style (Elastic, Web, Harp, Plasma, Tendon)
  +/-  : Adjust string segments (smoothness)
  G    : Toggle gravity sag
  H    : Toggle hand skeleton
  C    : Clear particles
  F    : Toggle FPS
  Q    : Quit
"""

import cv2
import numpy as np
import mediapipe as mp
import time
import math
import os
from collections import deque

# ─── MediaPipe ───────────────────────────────────────────────────
HandLandmarker = mp.tasks.vision.HandLandmarker
HandLandmarkerOptions = mp.tasks.vision.HandLandmarkerOptions
HandLandmarkerResult = mp.tasks.vision.HandLandmarkerResult
RunningMode = mp.tasks.vision.RunningMode
BaseOptions = mp.tasks.BaseOptions

FINGER_TIPS = [4, 8, 12, 16, 20]
FINGER_PIPS = [3, 6, 10, 14, 18]
WRIST = 0

HAND_CONNS = [
    (0,1),(1,2),(2,3),(3,4),(0,5),(5,6),(6,7),(7,8),
    (0,9),(9,10),(10,11),(11,12),(0,13),(13,14),(14,15),(15,16),
    (0,17),(17,18),(18,19),(19,20),(5,9),(9,13),(13,17),
]

# ─── String connection pairs (landmarks on hand A → hand B) ─────
# Tips, pips, mcps, wrist — full web of connections
STRING_PAIRS_ELASTIC = [(t, t) for t in FINGER_TIPS]  # tip-to-tip only
STRING_PAIRS_WEB = [(i, j) for i in FINGER_TIPS for j in FINGER_TIPS]  # full web
STRING_PAIRS_HARP = [(i, i) for i in range(21)]  # every landmark
STRING_PAIRS_PLASMA = [(FINGER_TIPS[i], FINGER_TIPS[(i+1)%5]) for i in range(5)] + [(t,t) for t in FINGER_TIPS]
STRING_PAIRS_TENDON = [(0,0)] + [(t,t) for t in FINGER_TIPS] + [(t,0) for t in FINGER_TIPS] + [(0,t) for t in FINGER_TIPS]


def hsv_bgr(h, s, v):
    c = np.uint8([[[h, s, v]]])
    return tuple(int(x) for x in cv2.cvtColor(c, cv2.COLOR_HSV2BGR)[0, 0])


# ─── Elastic String Renderer ────────────────────────────────────
class StringRenderer:
    def __init__(self):
        self.prev_tensions = {}
        self.vibrations = {}
        self.particles = []

    def bezier_sag(self, p1, p2, sag, segments):
        """Generate a sagging bezier curve between two points."""
        pts = []
        mx, my = (p1[0]+p2[0])//2, (p1[1]+p2[1])//2
        ctrl = (mx, my + sag)
        for i in range(segments + 1):
            t = i / segments
            it = 1 - t
            x = int(it*it*p1[0] + 2*it*t*ctrl[0] + t*t*p2[0])
            y = int(it*it*p1[1] + 2*it*t*ctrl[1] + t*t*p2[1])
            pts.append((x, y))
        return pts

    def wavy_string(self, p1, p2, amplitude, freq, phase, segments):
        """Generate a vibrating string with sinusoidal waves."""
        pts = []
        dx, dy = p2[0]-p1[0], p2[1]-p1[1]
        length = max(1, math.sqrt(dx*dx + dy*dy))
        nx, ny = -dy/length, dx/length  # normal direction

        for i in range(segments + 1):
            t = i / segments
            bx = p1[0] + dx * t
            by = p1[1] + dy * t
            # Wave envelope: zero at endpoints, max in middle
            envelope = math.sin(t * math.pi)
            wave = math.sin(t * freq * math.pi + phase) * amplitude * envelope
            x = int(bx + nx * wave)
            y = int(by + ny * wave)
            pts.append((x, y))
        return pts

    def compute_tension(self, p1, p2, rest_length=100):
        d = math.sqrt((p2[0]-p1[0])**2 + (p2[1]-p1[1])**2)
        return max(0, min(1, (d - rest_length) / (rest_length * 2)))

    def emit_particles(self, x, y, color, count=2):
        for _ in range(count):
            self.particles.append({
                'x': float(x), 'y': float(y),
                'vx': (np.random.random()-0.5)*4,
                'vy': (np.random.random()-0.5)*4,
                'life': 1.0, 'color': color, 'size': 2+np.random.random()*3
            })

    def update_particles(self):
        alive = []
        for p in self.particles:
            p['x'] += p['vx']
            p['y'] += p['vy']
            p['life'] -= 0.03
            p['size'] *= 0.97
            if p['life'] > 0 and p['size'] > 0.5:
                alive.append(p)
        self.particles = alive[-500:]  # cap

    def draw_particles(self, frame, glow):
        for p in self.particles:
            x, y = int(p['x']), int(p['y'])
            s = max(1, int(p['size']))
            a = p['life']
            c = tuple(min(255, int(v*a)) for v in p['color'])
            cv2.circle(frame, (x, y), s, c, -1, cv2.LINE_AA)
            cv2.circle(glow, (x, y), s+3, c, -1, cv2.LINE_AA)

    def draw_string(self, frame, glow, p1, p2, key, style, gravity, segments, t_now):
        dist = math.sqrt((p2[0]-p1[0])**2 + (p2[1]-p1[1])**2)
        tension = self.compute_tension(p1, p2, rest_length=80)

        # Vibration from tension changes
        prev_t = self.prev_tensions.get(key, tension)
        delta = abs(tension - prev_t)
        vib = self.vibrations.get(key, 0)
        vib = vib * 0.92 + delta * 80  # accumulate vibration
        self.vibrations[key] = vib
        self.prev_tensions[key] = tension

        # Color based on tension: cool blue → hot magenta
        hue = int(120 - tension * 120)  # green→red in HSV
        if hue < 0: hue += 180
        base_color = hsv_bgr(hue, 255, 255)

        # String thickness based on tension
        thickness = max(1, int(2 + (1-tension) * 4))
        glow_thick = thickness + int(6 + tension * 10)

        # Generate string curve
        if style == "elastic":
            sag = int((1-tension) * 60 * (1 if gravity else 0))
            amp = vib * (1-tension*0.5)
            pts = self.wavy_string(p1, p2, amp, 3+tension*4, t_now*8+key*0.7, segments)
            if gravity and sag > 5:
                sag_pts = self.bezier_sag(p1, p2, sag, segments)
                pts = [(int((a[0]+b[0])/2), int((a[1]+b[1])/2)) for a, b in zip(pts, sag_pts)]

        elif style == "web":
            amp = vib * 0.5
            pts = self.wavy_string(p1, p2, amp, 2, t_now*5+key*1.3, segments)

        elif style == "harp":
            sag = int((1-tension) * 30 * (1 if gravity else 0))
            pts = self.bezier_sag(p1, p2, sag, segments)

        elif style == "plasma":
            amp = 8 + vib + math.sin(t_now*2+key)*5
            pts = self.wavy_string(p1, p2, amp, 5+math.sin(t_now+key)*2, t_now*6+key, segments)

        elif style == "tendon":
            # Organic tendon with multiple wave harmonics
            pts_base = self.wavy_string(p1, p2, vib*0.8, 2, t_now*4+key, segments)
            pts_harm = self.wavy_string(p1, p2, vib*0.3+2, 5, t_now*10+key*2, segments)
            pts = [(int((a[0]+b[0])/2), int((a[1]+b[1])/2)) for a, b in zip(pts_base, pts_harm)]
        else:
            pts = [p1, p2]

        if len(pts) < 2:
            return

        # Draw the string with gradient color along its length
        for i in range(1, len(pts)):
            t = i / len(pts)
            # Gradient: shift hue along string
            h2 = (hue + int(t * 30)) % 180
            seg_color = hsv_bgr(h2, 255, int(200 + 55*tension))
            glow_color = tuple(min(255, int(v * (0.4+tension*0.6))) for v in seg_color)

            cv2.line(frame, pts[i-1], pts[i], seg_color, thickness, cv2.LINE_AA)
            cv2.line(glow, pts[i-1], pts[i], glow_color, glow_thick, cv2.LINE_AA)

        # Emit particles at high tension points
        if tension > 0.5:
            mid = pts[len(pts)//2]
            self.emit_particles(mid[0], mid[1], base_color, int(tension*3))

        # Bright dots at connection points
        for pt in [p1, p2]:
            cv2.circle(frame, pt, int(4+tension*4), base_color, -1, cv2.LINE_AA)
            cv2.circle(glow, pt, int(8+tension*6), base_color, -1, cv2.LINE_AA)


# ─── Modes ───────────────────────────────────────────────────────
MODES = {
    1: ("Elastic Strings", "elastic", STRING_PAIRS_ELASTIC),
    2: ("String Web", "web", STRING_PAIRS_WEB),
    3: ("Laser Harp", "harp", STRING_PAIRS_HARP),
    4: ("Plasma Threads", "plasma", STRING_PAIRS_PLASMA),
    5: ("Organic Tendons", "tendon", STRING_PAIRS_TENDON),
}


# ─── HUD ─────────────────────────────────────────────────────────
def draw_hud(frame, mode_name, mode_id, fps, n_hands, segs, show_fps):
    h, w = frame.shape[:2]
    ov = frame.copy()
    cv2.rectangle(ov, (0,0), (w,52), (10,10,15), -1)
    cv2.addWeighted(ov, 0.75, frame, 0.25, 0, frame)

    cv2.putText(frame, "Hand Magic", (16,35), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (200,140,255), 2, cv2.LINE_AA)
    cv2.putText(frame, f"[{mode_id}] {mode_name}", (w//2-100,35), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (180,180,200), 1, cv2.LINE_AA)

    if show_fps:
        cv2.putText(frame, f"{fps:.0f} FPS", (w-110,35), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (100,200,100), 1, cv2.LINE_AA)

    hc = (100,255,100) if n_hands == 2 else (100,100,255) if n_hands == 1 else (100,100,150)
    ht = f"{n_hands} Hands" if n_hands != 1 else "1 Hand"
    if n_hands == 0: ht = "No Hands"
    cv2.putText(frame, ht, (w-260,35), cv2.FONT_HERSHEY_SIMPLEX, 0.55, hc, 1, cv2.LINE_AA)

    if n_hands < 2:
        hint = "Show BOTH hands to create strings" if n_hands < 2 else ""
        if hint:
            tsz = cv2.getTextSize(hint, cv2.FONT_HERSHEY_SIMPLEX, 0.7, 2)[0]
            tx, ty = (w-tsz[0])//2, h-50
            ov2 = frame.copy()
            cv2.rectangle(ov2, (tx-20,ty-30), (tx+tsz[0]+20,ty+10), (10,10,15), -1)
            cv2.addWeighted(ov2, 0.7, frame, 0.3, 0, frame)
            cv2.putText(frame, hint, (tx,ty), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (180,130,255), 2, cv2.LINE_AA)

    cv2.putText(frame, f"Segments: {segs}", (16,h-16), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (100,100,130), 1, cv2.LINE_AA)
    cv2.putText(frame, "1-5: Modes | +/-: Smooth | G: Gravity | C: Clear | Q: Quit", (w//2-240,h-16),
                cv2.FONT_HERSHEY_SIMPLEX, 0.36, (70,70,90), 1, cv2.LINE_AA)


def draw_skeleton(frame, lms, w, h):
    for a, b in HAND_CONNS:
        cv2.line(frame, (int(lms[a].x*w),int(lms[a].y*h)), (int(lms[b].x*w),int(lms[b].y*h)),
                 (80,50,120), 1, cv2.LINE_AA)
    for i, lm in enumerate(lms):
        r = 3 if i in FINGER_TIPS else 2
        c = (180,100,255) if i in FINGER_TIPS else (80,60,120)
        cv2.circle(frame, (int(lm.x*w),int(lm.y*h)), r, c, -1, cv2.LINE_AA)


def sort_hands_left_right(result, w):
    """Sort detected hands into left/right by x-position of wrist."""
    if not result or not result.hand_landmarks or len(result.hand_landmarks) < 2:
        return None, None
    hands = list(result.hand_landmarks)
    # Use wrist x to determine left/right (mirrored view)
    wx = [h[WRIST].x for h in hands]
    if wx[0] < wx[1]:
        return hands[0], hands[1]  # left, right
    return hands[1], hands[0]


# ─── Main ────────────────────────────────────────────────────────
def main():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    model_path = os.path.join(script_dir, "hand_landmarker.task")

    if not os.path.exists(model_path):
        print(f"Model not found: {model_path}")
        print('Run: curl -L -o hand_landmarker.task "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"')
        return

    cap = cv2.VideoCapture(0)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
    cap.set(cv2.CAP_PROP_FPS, 30)
    if not cap.isOpened():
        print("Error: Camera not available.")
        return

    print(f"Camera: {int(cap.get(3))}x{int(cap.get(4))}")

    # State
    mode = 1
    segments = 30
    gravity = True
    show_skel = False
    show_fps = True

    renderer = StringRenderer()
    latest_result = [None]
    ts = [0]

    def on_result(result, img, t_ms):
        latest_result[0] = result
        ts[0] = t_ms

    options = HandLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=model_path),
        running_mode=RunningMode.LIVE_STREAM,
        num_hands=2,
        min_hand_detection_confidence=0.5,
        min_hand_presence_confidence=0.5,
        min_tracking_confidence=0.5,
        result_callback=on_result,
    )

    win = "Hand Magic"
    cv2.namedWindow(win, cv2.WINDOW_NORMAL)
    cv2.resizeWindow(win, 1280, 720)

    prev_t = time.time()
    fps = 0.0
    timestamp = 0

    with HandLandmarker.create_from_options(options) as landmarker:
        print("Hand Magic — TouchDesigner Strings Mode")
        print("Show BOTH hands to create elastic strings between them!")
        print("Controls: 1-5 Modes | +/- Smoothness | G Gravity | Q Quit")

        while cap.isOpened():
            ok, frame = cap.read()
            if not ok:
                continue

            frame = cv2.flip(frame, 1)
            h, w = frame.shape[:2]

            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            timestamp += 33
            landmarker.detect_async(mp_img, timestamp)

            glow = np.zeros_like(frame)
            result = latest_result[0]
            n_hands = len(result.hand_landmarks) if result and result.hand_landmarks else 0

            t_now = time.time()

            if n_hands >= 2:
                left, right = sort_hands_left_right(result, w)

                if left is not None and right is not None:
                    _, style, pairs = MODES[mode]

                    for idx, (li, ri) in enumerate(pairs):
                        p1 = (int(left[li].x * w), int(left[li].y * h))
                        p2 = (int(right[ri].x * w), int(right[ri].y * h))
                        renderer.draw_string(frame, glow, p1, p2, idx, style, gravity, segments, t_now)

                    if show_skel:
                        draw_skeleton(frame, left, w, h)
                        draw_skeleton(frame, right, w, h)

            # Particles
            renderer.update_particles()
            renderer.draw_particles(frame, glow)

            # Glow blend
            blurred = cv2.GaussianBlur(glow, (31, 31), 15)
            frame = cv2.add(frame, blurred)

            # FPS
            ct = time.time()
            fps = fps * 0.9 + (1.0 / max(0.001, ct - prev_t)) * 0.1
            prev_t = ct

            draw_hud(frame, MODES[mode][0], mode, fps, n_hands, segments, show_fps)
            cv2.imshow(win, frame)

            key = cv2.waitKey(1) & 0xFF
            if key == ord('q') or key == 27:
                break
            elif key == ord('c'):
                renderer.particles.clear()
            elif key == ord('h'):
                show_skel = not show_skel
            elif key == ord('g'):
                gravity = not gravity
                print(f"Gravity: {'ON' if gravity else 'OFF'}")
            elif key == ord('f'):
                show_fps = not show_fps
            elif key in [ord(str(i)) for i in range(1, 6)]:
                mode = int(chr(key))
                renderer.prev_tensions.clear()
                renderer.vibrations.clear()
                print(f"Mode: {MODES[mode][0]}")
            elif key == ord('+') or key == ord('='):
                segments = min(80, segments + 5)
            elif key == ord('-') or key == ord('_'):
                segments = max(5, segments - 5)

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
