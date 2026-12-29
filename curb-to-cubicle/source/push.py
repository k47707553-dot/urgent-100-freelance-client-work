# Adds the push transition to slides 2-8 so the scene pans continuously.
import zipfile,os,sys
f=sys.argv[1];t=f+".tmp"
with zipfile.ZipFile(f) as i,zipfile.ZipFile(t,"w",zipfile.ZIP_DEFLATED) as o:
    for n in i.namelist():
        d=i.read(n)
        if n in {f"ppt/slides/slide{k}.xml" for k in range(2,9)}:
            x=d.decode();assert "<p:transition" not in x and "</p:clrMapOvr>" in x
            d=x.replace("</p:clrMapOvr>",'</p:clrMapOvr><p:transition spd="slow"><p:push dir="l"/></p:transition>').encode()
        o.writestr(n,d)
os.replace(t,f)
