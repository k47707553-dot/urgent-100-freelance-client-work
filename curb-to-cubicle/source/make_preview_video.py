import subprocess,glob,sys
F=sorted(glob.glob(sys.argv[1]+"/s-*.png"))[:14];hold,tr=2.3,.9
cmd=["ffmpeg","-y","-loglevel","error"]
for f in F:cmd+=["-loop","1","-t",str(hold+tr),"-r","30","-i",f]
fc="".join(f"[{i}:v]scale=1920:1080,setsar=1,format=yuv420p[a{i}];" for i in range(len(F)));p="a0"
for i in range(1,len(F)):
    kind="slideleft" if i<8 else "fade"
    fc+=f"[{p}][a{i}]xfade=transition={kind}:duration={tr}:offset={i*hold:.2f}[x{i}];";p=f"x{i}"
cmd+=["-filter_complex",fc.rstrip(";"),"-map",f"[{p}]","-c:v","libx264","-crf","20","-preset","medium","-pix_fmt","yuv420p","-movflags","+faststart",sys.argv[2]]
subprocess.run(cmd,check=True)
