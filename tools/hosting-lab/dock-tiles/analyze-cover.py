import subprocess, sys
f = sys.argv[1]; W, H = 171, 111
probe = subprocess.run(["ffprobe","-v","error","-select_streams","v:0","-show_entries","stream=r_frame_rate,nb_frames","-of","csv=p=0",f],capture_output=True,text=True).stdout.strip()
raw = subprocess.run(["ffmpeg","-v","error","-i",f,"-vf",f"scale={W}:{H}","-f","rawvideo","-pix_fmt","rgb24","-"],capture_output=True).stdout
n = len(raw)//(W*H*3)
print("frames", n, "rate", probe)
prev_bar = None; prev_tick = None; still_bar = 0; still_tick = 0; rows = []
for i in range(n):
    fr = raw[i*W*H*3:(i+1)*W*H*3]
    mag = green = other = 0
    for j in range(0, W*H*3, 3):
        r,g,b = fr[j],fr[j+1],fr[j+2]
        if r>200 and g<60 and b>200: mag += 1
        elif g>150 and r<80 and b<80: green += 1
        else: other += 1
    tot = W*H
    # spinner region: centre 30x30; tick row near bottom
    cx, cy = W//2, H//2
    bar = bytes(fr[((y*W)+x)*3+c] for y in range(cy-12,cy+12) for x in range(cx-12,cx+12) for c in range(3))
    tick = bytes(fr[((y*W)+x)*3+c] for y in range(H-8,H-3) for x in range(0,W) for c in range(3))
    if prev_bar is not None and bar == prev_bar: still_bar += 1
    if prev_tick is not None and tick == prev_tick: still_tick += 1
    prev_bar, prev_tick = bar, tick
    rows.append((i, mag*100/tot, green*100/tot, other*100/tot))
low = [r for r in rows if r[1] < 97]
print("frames with cover < 97%:", len(low))
for r in low[:40]: print("  frame %d: cover %.1f%% green %.1f%% other %.1f%%" % r)
print("min cover %.1f%%, max green %.1f%%" % (min(r[1] for r in rows), max(r[2] for r in rows)))
print("spinner unchanged between consecutive frames:", still_bar, "of", n-1, "; main-thread marker unchanged:", still_tick)
