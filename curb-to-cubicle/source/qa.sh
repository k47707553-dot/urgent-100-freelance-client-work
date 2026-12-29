#!/bin/bash
SK=/root/.claude/skills/synced/bac82814-a7cf-4d07-84ca-39c0a3da0d0f_7a43d381-a943-4358-a193-47065867eb02/pptx/scripts/office
cd "$(dirname "$0")" && node build.js && python3 push.py ../Curb-to-Cubicle_Client-Presentation.pptx && cd ..
for f in Curb*.pptx; do python3 $SK/validate.py $f; python3 $SK/soffice.py --headless --convert-to pdf $f >/dev/null 2>&1; done
mkdir -p /tmp/claude-0/s/677235179175/scratchpad/q
pdftoppm -jpeg -r 72 Curb-to-Cubicle_Client-Presentation.pdf /tmp/claude-0/s/677235179175/scratchpad/q/c & pdftoppm -jpeg -r 72 Curb-to-Cubicle_Sales-Rep-Playbook.pdf /tmp/claude-0/s/677235179175/scratchpad/q/r & wait
python3 - <<'P'
from PIL import Image;import glob
Q="/tmp/claude-0/s/677235179175/scratchpad/q/"
for t,n in(("c",8),("r",6)):
    F=sorted(glob.glob(Q+t+"-*.jpg"))
    for k in range(0,len(F),n):
        W=Image.new("RGB",(1930,(n//2)*545),"#888")
        for j,f in enumerate(F[k:k+n]):W.paste(Image.open(f).resize((960,540)),((j%2)*970,(j//2)*545))
        W.save(f"{Q}sheet_{t}{k//n}.png")
P
ls -la
