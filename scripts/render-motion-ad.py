"""Render the revised Monotap typographic film locally; never publish to the site.

1280 captures are not required: capture-video-assets.mjs with
MONOTAP_CAPTURE_SCALE=3 supplies crisp real UI crops for a 1080x1920 film.
Requires Pillow, numpy, imageio-ffmpeg, fonttools and brotli.
"""
from pathlib import Path
from functools import lru_cache
import argparse, math, subprocess, wave, json
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from fontTools.ttLib import TTFont
import imageio_ffmpeg

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'artifacts/media'
CAP=OUT/'captures'
W,H=1080,1920
FPS=30
DURATION=27
CHARCOAL='#141A17'
FOREST='#203A2B'
SAGE='#DFE8D5'
COPPER='#D4A277'
GREEN='#427B54'
OUT.mkdir(parents=True,exist_ok=True)
tt=TTFont(ROOT/'public/fonts/manrope.woff2'); tt.flavor=None; tt.save(OUT/'manrope.ttf')

@lru_cache(None)
def font(size,weight=650):
    f=ImageFont.truetype(str(OUT/'manrope.ttf'),int(size))
    f.set_variation_by_axes([weight])
    return f

def clamp(x): return max(0,min(1,x))
def ease(x): return 1-(1-clamp(x))**4
def spring(x):
    x=clamp(x)
    return 1-math.cos(x*4.4)*math.exp(-x*7.5)

@lru_cache(None)
def texture(color):
    # A fixed, subtle photographic grain. No glow, gradients, or floating rings.
    rgb=np.array(Image.new('RGB',(1,1),color))[0,0]
    grain=np.random.default_rng(13).normal(0,.8,(H,W,1))
    return Image.fromarray(np.clip(rgb+grain,0,255).astype(np.uint8)).convert('RGBA')

@lru_cache(None)
def shot(name):
    image=Image.open(CAP/f'{name}.png').convert('RGBA')
    return image

@lru_cache(None)
def crop(name):
    image=shot('mobile-dashboard')
    boxes={
        'primary':(72,690,1098,1794),
        'button':(156,1426,1016,1620),
        'name':(133,777,998,1195),
        'saved':(68,1851,1100,2102),
        'reassurance':(71,2146,1092,2274),
    }
    if name=='contacts': return shot('mobile-contacts').crop((58,250,1116,2280))
    if name=='contact-detail': return shot('mobile-contacts').crop((73,476,1095,1248))
    return image.crop(boxes[name])

def put(im,src,box,zoom=1,angle=0,position=(.5,.5),cover=False,radius=30):
    x,y,w,h=map(int,box)
    factor=(max if cover else min)(w/src.width,h/src.height)*zoom
    resized=src.resize((int(src.width*factor),int(src.height*factor)),Image.Resampling.LANCZOS)
    panel=Image.new('RGBA',(w,h))
    ox=int((w-resized.width)*position[0]); oy=int((h-resized.height)*position[1])
    panel.alpha_composite(resized,(ox,oy))
    if radius:
        mask=Image.new('L',(w,h)); ImageDraw.Draw(mask).rounded_rectangle((0,0,w-1,h-1),radius=radius,fill=255)
        panel.putalpha(Image.composite(panel.getchannel('A'),Image.new('L',(w,h)),mask))
    if angle:
        panel=panel.rotate(angle,Image.Resampling.BICUBIC,expand=True)
        x-=int((panel.width-w)/2); y-=int((panel.height-h)/2)
    im.alpha_composite(panel,(x,y))

def text(im,x,y,label,size,fill=SAGE,weight=650,anchor=None):
    ImageDraw.Draw(im).text((int(x),int(y)),label,fill=fill,font=font(size,weight),anchor=anchor,spacing=int(size*.08))

def kinetic(im,label,x,y,size,local,fill=SAGE,weight=750,tracking=0,stagger=.016,delay=0):
    d=ImageDraw.Draw(im); f=font(size,weight)
    px=x
    for i,char in enumerate(label):
        p=spring((local-delay-i*stagger)/.55)
        yy=y+int((1-p)*120)
        color=fill
        if local>=delay+i*stagger:
            d.text((int(px),int(yy)),char,font=f,fill=color)
        px+=d.textlength(char,font=f)+tracking

def arrow(im,x,y,size=42,color=COPPER,width=6):
    d=ImageDraw.Draw(im)
    d.line((x,y+size,x+size,y),fill=color,width=width)
    d.line((x,y,x+size,y,x+size,y+size),fill=color,width=width)

def line(im,y,local,color=COPPER,x=75,length=930):
    d=ImageDraw.Draw(im)
    d.line((x,y,x+length*ease(local/.55),y),fill=color,width=3)

def frame(t):
    # Each scene has a clear visual task. Cuts land on a 120 BPM beat.
    im=texture(CHARCOAL).copy()
    if t<2:
        if t<.5:
            kinetic(im,'A',74,440,420,t,SAGE,800,stagger=0)
        elif t<1:
            kinetic(im,'LITTLE',74,770,176,t-.5,SAGE,750,stagger=.012)
            text(im,75,515,'A',160,COPPER,400)
        else:
            local=t-1
            text(im,75,404,'A little',141,SAGE,400)
            kinetic(im,'tap.',49,677,350,local,SAGE,800,stagger=.025)
            line(im,1193,local)
            text(im,75,1280,'monotap.',43,COPPER,600)
    elif t<4:
        local=t-2
        # Match-cut the round dot in "tap." to the real call button.
        p=ease(local/.55)
        put(im,crop('button'),(75+(1-p)*210,792,930,240),zoom=1+.015*(1-p),angle=-5*(1-p),cover=False,radius=120)
        text(im,75,305,'Within',148,SAGE,400)
        kinetic(im,'reach.',75,498,173,local,SAGE,750,stagger=.02)
        text(im,75,1434,'Your person. One tap away.',37,COPPER,500)
        arrow(im,953,1440,43)
    elif t<6:
        local=t-4
        im=texture(SAGE).copy()
        kinetic(im,'YOUR',72,234,184,local,CHARCOAL,750)
        kinetic(im,'PEOPLE.',72,445,169,local,CHARCOAL,750,delay=.1)
        d=ImageDraw.Draw(im)
        d.rectangle((75,739,1005,747),fill=COPPER)
        # Actual contact name and relationship, cropped directly from the app.
        put(im,crop('name'),(67,959,946,452),zoom=1+.012*local/2,cover=True,radius=0)
        text(im,75,1610,'Familiar. Personal. Yours.',33,FOREST,500)
    elif t<9:
        local=t-6
        text(im,75,213,'Your go-to.',97,SAGE,500)
        line(im,394,local)
        # No device bezel: the live product card is the visual itself.
        p=ease(local/.65)
        put(im,crop('primary'),(92+int((1-p)*170),560+int((1-p)*100),900,1005),zoom=1.01+.025*max(0,local-1),angle=2.2*(1-ease(local/1.3)),cover=True,radius=64)
        text(im,75,1685,'Right here.',64,COPPER,500)
        arrow(im,954,1701,42)
    elif t<11:
        local=t-9
        # A typographic close-up: from contact name to call button on the beat.
        if local<.75:
            im=texture(GREEN).copy()
            put(im,crop('name'),(-17,613,1114,552),zoom=1.25,cover=True,radius=0,position=(.16,.34))
            text(im,75,353,'Your person.',74,SAGE,450)
            text(im,75,1510,'No searching.',48,SAGE,500)
        else:
            im=texture(GREEN).copy()
            put(im,crop('button'),(73,805,934,213),zoom=1.005,cover=True,radius=106)
            text(im,75,375,'One tap.',163,SAGE,750)
            text(im,75,1455,'You confirm the call.',39,SAGE,500)
    elif t<13:
        local=t-11
        kinetic(im,'ONE',74,427,256,local,SAGE,800,stagger=.02)
        kinetic(im,'TAP.',61,738,285,local,COPPER,800,stagger=.022,delay=.15)
        line(im,1237,local)
        text(im,75,1360,'A little reassurance.',42,SAGE,500)
        # One brief match-cut aperture, not a recurring decoration.
        if local>1.65:
            p=ease((local-1.65)/.35)
            ImageDraw.Draw(im).rectangle((0,H*(1-p),W,H),fill=SAGE)
    elif t<16.5:
        local=t-13
        im=texture(SAGE).copy()
        text(im,75,185,'Your',125,CHARCOAL,450)
        kinetic(im,'circle.',70,335,193,local,CHARCOAL,750)
        line(im,629,local,COPPER)
        # Smooth crop pan reveals the app's real contact list, then rests.
        position=.04+.38*ease(max(0,local-.6)/2)
        put(im,crop('contacts'),(80,750,920,976),zoom=1.01,cover=True,position=(.5,position),radius=38)
        text(im,75,1782,'A few familiar people.',35,FOREST,500)
    elif t<18.5:
        local=t-16.5
        text(im,75,355,'Your contacts.',94,SAGE,500)
        kinetic(im,'Your',76,654,158,local,SAGE,750)
        kinetic(im,'device.',72,846,171,local,COPPER,750,delay=.1)
        put(im,crop('reassurance'),(73,1267,934,180),cover=False,radius=6)
        text(im,75,1566,'Contact numbers stay with you.',35,SAGE,450)
    elif t<20.5:
        local=t-18.5
        # Four precisely timed macro cuts: person / button / circle / button.
        beat=int(local/.5)
        chosen=['name','button','contact-detail','button'][min(beat,3)]
        color=[GREEN,CHARCOAL,SAGE,FOREST][min(beat,3)]
        im=texture(color).copy()
        put(im,crop(chosen),(-20,507,1120,880 if chosen in ['name','contact-detail'] else 330),zoom=1.15,cover=True,radius=0)
        foreground=CHARCOAL if beat==2 else SAGE
        words=['PERSON.','TAP.','CIRCLE.','CLOSE.']
        text(im,75,1432,words[min(beat,3)],118,foreground,800)
        line(im,1710,local% .5)
    elif t<23:
        local=t-20.5
        # A deliberate freeze and quieter sound after the fast macro edit.
        kinetic(im,'A little',75,615,130,local,SAGE,450,stagger=.01)
        kinetic(im,'peace of',75,802,130,local,SAGE,450,stagger=.01,delay=.12)
        kinetic(im,'mind.',75,976,167,local,COPPER,650,stagger=.025,delay=.24)
        line(im,1371,local)
    else:
        local=t-23
        p=ease(local/.6)
        # Genuine original mark, unchanged. The existing wordmark uses Manrope.
        mark=Image.open(ROOT/'public/icons/icon-512.png').convert('RGBA').resize((207,207),Image.Resampling.LANCZOS)
        im.alpha_composite(mark,(75,415+int((1-p)*60)))
        text(im,68,735,'monotap.',184,SAGE,750)
        line(im,1030,local)
        text(im,75,1133,'Keep your people close.',47,COPPER,450)
        text(im,75,1480,'monotapv2.pages.dev',41,SAGE,500)
        arrow(im,941,1487,43)
    return im.convert('RGB')

def sound():
    sr=48000; n=sr*DURATION; audio=np.zeros(n)
    rng=np.random.default_rng(18)
    def add(start,value):
        index=round(start*sr)
        if index<0: value=value[-index:]; index=0
        length=min(len(value),n-index)
        if length>0: audio[index:index+length]+=value[:length]
    # Custom electronic rhythm at 120 BPM, composed specifically to this edit.
    for i,start in enumerate(np.arange(0,DURATION,.5)):
        if 20.5<=start<23: continue
        time=np.arange(round(.28*sr))/sr
        kick=np.sin(2*np.pi*(48*time+1.7*(1-np.exp(-time*45))))*np.exp(-time*19)*.58
        add(start,kick)
        if i%2==1:
            time=np.arange(round(.16*sr))/sr
            noise=rng.normal(0,1,len(time))
            snare=(noise*.15+np.sin(2*np.pi*172*time)*.18)*np.exp(-time*32)
            add(start,snare)
        if start>=4 and start<20.5:
            time=np.arange(round(.38*sr))/sr
            note=[65.41,65.41,87.31,73.42,65.41,98,87.31,73.42][i%8]
            bass=(np.sin(2*np.pi*note*time)+.18*np.sin(4*np.pi*note*time))*np.exp(-time*8)*.24
            add(start,bass)
    for i,start in enumerate(np.arange(2,20.5,.25)):
        time=np.arange(round(.055*sr))/sr
        noise=rng.normal(0,1,len(time)); high=noise-np.roll(noise,1)
        add(start,high*np.exp(-time*95)*(.027 if i%2 else .047))
    # Sparse chord hits and long breathing section.
    for start in [0,4,6,11,13,16.5,20.5,23]:
        length=2.5 if start==20.5 else 1.1
        time=np.arange(round(length*sr))/sr
        chord=sum(np.sin(2*np.pi*f*time) for f in [130.81,164.81,196])/3
        env=np.minimum(1,time/.045)*np.exp(-time*(.8 if start==20.5 else 3))
        add(start,chord*env*.16)
    # Compact edit whooshes before the dramatic cuts; no borrowed music.
    for cut in [2,4,6,9,11,13,16.5,18.5,20.5,23]:
        time=np.arange(round(.26*sr))/sr
        noise=rng.normal(0,1,len(time)); shaped=np.sin(np.pi*time/.26)**2
        add(cut-.18,noise*shaped*.024)
    time=np.arange(n)/sr
    audio*=np.minimum(1,time/.015)*np.minimum(1,(DURATION-time)/.7)
    audio*=.89/max(.89,np.max(np.abs(audio)))
    path=OUT/'monotap-ad-v2-soundtrack.wav'
    stereo=np.column_stack([audio,np.roll(audio,5)*.98])
    with wave.open(str(path),'wb') as wav:
        wav.setnchannels(2); wav.setsampwidth(2); wav.setframerate(sr)
        wav.writeframes((np.clip(stereo,-1,1)*32767).astype(np.int16).tobytes())
    return path

def contact_sheet():
    moments=[1.65,3.2,5.3,7.7,10.2,12.2,14.8,17.7,21.8,25]
    sheet=Image.new('RGB',(270*5,480*2),CHARCOAL)
    for i,t in enumerate(moments):
        im=frame(t)
        im.save(OUT/f'ad-v2-scene-{i+1}.png')
        sheet.paste(im.resize((270,480),Image.Resampling.LANCZOS),((i%5)*270,(i//5)*480))
    sheet.save(OUT/'ad-v2-contact-sheet.png')
    frame(25).save(OUT/'ad-v2-poster.png')

def render():
    soundtrack=sound()
    ffmpeg=imageio_ffmpeg.get_ffmpeg_exe()
    output=OUT/'monotap-ad-v2.mp4'
    cmd=[ffmpeg,'-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-i',str(soundtrack),'-c:v','libx264','-preset','fast','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart','-t',str(DURATION),str(output)]
    process=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    for i in range(FPS*DURATION):
        process.stdin.write(frame(i/FPS).tobytes())
        if i%(FPS*3)==0: print(f'ad v2: {i/FPS:.0f}/{DURATION}s',flush=True)
    process.stdin.close()
    if process.wait()!=0: raise RuntimeError('Ad encoding failed')
    metadata={'file':output.name,'width':W,'height':H,'fps':FPS,'durationSeconds':DURATION,'video':'H264 High yuv420p','audio':'AAC stereo 48000Hz','bytes':output.stat().st_size,'websitePublished':False}
    (OUT/'ad-v2-metadata.json').write_text(json.dumps(metadata,indent=2))
    print(json.dumps(metadata),flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser(); parser.add_argument('--preview-only',action='store_true'); args=parser.parse_args()
    contact_sheet()
    if not args.preview_only: render()
