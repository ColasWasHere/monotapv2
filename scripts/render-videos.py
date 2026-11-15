"""Render Monotap's two product videos from real UI captures, offline.

Requires Pillow, numpy, imageio-ffmpeg and fonttools. Run capture-video-assets.mjs
against Vite first, optionally run video-narration.ps1, then this file.
No account secrets, private contacts, AI service, or network call is used here.
"""
from pathlib import Path
import math, subprocess, wave, json, argparse
from functools import lru_cache
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts/media'
CAP = OUT / 'captures'
OUT.mkdir(parents=True, exist_ok=True)
GREEN = '#427B54'
CREAM = '#F5F5F0'
INK = '#142C20'
MINT = '#CFE3AF'
FPS = 24
font_path = Path('C:/Windows/Fonts/segoeui.ttf')
try:
    from fontTools.ttLib import TTFont
    source = TTFont(ROOT / 'public/fonts/manrope.woff2')
    source.flavor = None
    source.save(OUT / 'manrope.ttf')
    font_path = OUT / 'manrope.ttf'
except Exception:
    pass

@lru_cache(None)
def font(size, bold=False):
    value = ImageFont.truetype(str(font_path), size)
    try:
        value.set_variation_by_axes([750 if bold else 500])
    except Exception:
        pass
    return value

@lru_cache(None)
def asset(name):
    return Image.open(CAP / f'{name}.png').convert('RGBA')

@lru_cache(None)
def logo(size):
    return Image.open(ROOT / 'public/icons/icon-512.png').convert('RGBA').resize((size,size), Image.Resampling.LANCZOS)

def ease(x):
    return 1 - (1-max(0,min(1,x)))**3

def fade(local, duration):
    return min(1, local/.45, max(0,(duration-local)/.35))

def text(draw, xy, label, size, fill=INK, bold=False, anchor=None):
    draw.text(xy, label, fill=fill, font=font(size,bold), anchor=anchor, spacing=int(size*.1))

def wrap(label, width, size, bold=False):
    measure = ImageDraw.Draw(Image.new('RGB',(1,1)))
    words=label.split(' '); lines=[]; line=''
    for word in words:
        candidate=(line+' '+word).strip()
        if measure.textlength(candidate,font=font(size,bold))>width and line:
            lines.append(line); line=word
        else:
            line=candidate
    lines.append(line)
    return '\n'.join(lines)

def image_panel(im, source, box, radius=22, zoom=1):
    x,y,w,h=[int(i) for i in box]
    src=source.copy()
    factor=min(w/src.width,h/src.height)*zoom
    sw,sh=int(src.width*factor),int(src.height*factor)
    src=src.resize((sw,sh),Image.Resampling.LANCZOS)
    panel=Image.new('RGBA',(w,h),'#FFFFFF')
    panel.alpha_composite(src,((w-sw)//2,(h-sh)//2))
    mask=Image.new('L',(w,h),0)
    ImageDraw.Draw(mask).rounded_rectangle((0,0,w-1,h-1),radius=radius,fill=255)
    panel.putalpha(mask)
    shadow=Image.new('RGBA',im.size)
    ImageDraw.Draw(shadow).rounded_rectangle((x+3,y+9,x+w+3,y+h+9),radius=radius,fill=(17,43,28,18))
    im.alpha_composite(shadow)
    im.alpha_composite(panel,(x,y))

def arrow(draw, xy, size, color, thickness=5):
    x,y=xy
    draw.line((x,y+size,x+size,y),fill=color,width=thickness)
    draw.line((x,y,x+size,y,x+size,y+size),fill=color,width=thickness)

def rings(draw, center, t, color, maximum=300, count=4):
    cx,cy=center
    for i in range(count):
        p=(t*.3+i/count)%1
        radius=45+p*maximum
        draw.ellipse((cx-radius,cy-radius,cx+radius,cy+radius),outline=color,width=2)

STEPS = [
    (4,'Your people.\nWithin reach.','A quick tour of Monotap.',None),
    (7,'Make it\nyours.','Create an account with a unique name, your school username, and a password.','signup'),
    (7,'Choose your\ngo-to person.','Enter a name and number. Check the details before saving.','editor'),
    (8,'One tap\nfrom here.','Tap Call contact. Your phone opens the dialer, where you confirm the call.','dashboard'),
    (7,'Build your\nlittle circle.','Add trusted contacts. Make the person you call most your one-tap contact.','contacts'),
    (7,'Know your\ncall access.','Two call-button uses per rolling 24 hours. Opening the dialer uses one.','call-panel'),
    (6,'Keep it\nclose.','Android: install the APK. iPhone: Safari > Share > Add to Home Screen.','install'),
]
TUTORIAL_DURATION=sum(s[0] for s in STEPS)

def tutorial(t):
    im=Image.new('RGBA',(1280,720),CREAM); draw=ImageDraw.Draw(im)
    im.alpha_composite(logo(38),(50,35))
    text(draw,(101,40),'monotap.',26,bold=True)
    text(draw,(1230,46),'THE QUICK TOUR',13,fill='#5F7868',anchor='ra')
    start=0
    for index,step in enumerate(STEPS):
        duration,title,body,shot=step
        if t < start+duration: break
        start+=duration
    local=t-start; progress=ease(local/.8); alpha=fade(local,duration)
    layer=Image.new('RGBA',im.size); ld=ImageDraw.Draw(layer)
    x=50+int((1-progress)*28)
    if index==0:
        rings(ld,(965,315),local,(66,123,84,60),350)
        layer.alpha_composite(logo(210),(860,210))
        text(ld,(x,220),title,77,bold=True)
        text(ld,(x,432),body,27,fill='#61746A')
        text(ld,(x,535),'A little setup. A little peace of mind.',19,fill=GREEN)
        arrow(ld,(1190,557),30,GREEN,5)
    else:
        text(ld,(x,153),f'0{index} / 06',20,fill=GREEN,bold=True)
        text(ld,(x,216),title,52,bold=True)
        text(ld,(x,390),wrap(body,390,22),22,fill='#54665B')
        if index==3:
            text(ld,(x,539),'You confirm the call.',18,fill=GREEN,bold=True)
        elif index==5:
            ld.rounded_rectangle((x,520,x+325,596),radius=17,fill=MINT)
            text(ld,(x+20,538),'2 uses / 24 hours',25,fill=INK,bold=True)
        else:
            arrow(ld,(x,550),24,GREEN,4)
        if shot in ['signup','editor','install']:
            src=asset(shot)
            image_panel(layer,src,(620,118,490,525),22)
        elif shot=='call-panel':
            image_panel(layer,asset(shot),(514,230,711,290),22)
            text(ld,(860,560),'Each use refreshes after 24 hours.',17,fill=GREEN,anchor='mm')
        else:
            image_panel(layer,asset(shot),(495,117,733,525),20,1.02+.02*local/duration)
    if alpha<1:
        layer.putalpha(layer.getchannel('A').point(lambda a: int(a*alpha)))
    im.alpha_composite(layer)
    draw=ImageDraw.Draw(im)
    draw.line((50,669,1230,669),fill='#D9E1D7',width=2)
    draw.line((50,669,50+1180*t/TUTORIAL_DURATION,669),fill=GREEN,width=3)
    text(draw,(50,686),'Sample contacts shown. No calls are placed in this tutorial.',12,fill='#6C7B6F')
    text(draw,(1230,686),f'{int(t):02d} / {TUTORIAL_DURATION:02d}',12,fill='#6C7B6F',anchor='ra')
    return im.convert('RGB')

def ad(t):
    im=Image.new('RGBA',(720,1280),INK); d=ImageDraw.Draw(im)
    beat=(t*2)%1
    # Intentionally restrained full-frame kinetic typography and orbit motion.
    if t<4:
        p=ease(t/.7)
        rings(d,(360,640),t,(85,129,90,100),480,5)
        text(d,(360,350+int((1-p)*100)),'A LITTLE',81,fill=CREAM,bold=True,anchor='mm')
        text(d,(360,494),'TAP.',146,fill=MINT,bold=True,anchor='mm')
        im.alpha_composite(logo(125),(298,703))
        if t>2.6:
            d=ImageDraw.Draw(im)
            text(d,(360,971),'A little peace of mind.',28,fill=CREAM,anchor='mm')
    elif t<8:
        local=t-4; p=ease(local/.5)
        im=Image.new('RGBA',(720,1280),MINT); d=ImageDraw.Draw(im)
        text(d,(55,143),'YOUR',104,bold=True)
        text(d,(55+int((1-p)*190),277),'PEOPLE.',104,bold=True)
        text(d,(60,421),'Within reach.',50,fill=GREEN,bold=True)
        for i,(label,cx,cy) in enumerate([('M',215,767),('A',528,854),('S',366,1048)]):
            d.line((360,652,cx,cy),fill='#9DBE8C',width=3)
            r=76+math.sin(local*2+i)*5
            d.ellipse((cx-r,cy-r,cx+r,cy+r),fill=GREEN)
            text(d,(cx,cy),label,62,fill=CREAM,bold=True,anchor='mm')
        d.ellipse((318,610,402,694),fill=INK)
        arrow(d,(345,630),28,CREAM,4)
    elif t<13:
        local=t-8
        text(d,(48,97),'ONE TAP.',74,fill=CREAM,bold=True)
        text(d,(52,208),'Your go-to person, right here.',24,fill=MINT)
        offset=int((1-ease(local/.7))*160)
        image_panel(im,asset('mobile-dashboard'),(103,315+offset,514,895),24,1.005+.02*local/5)
        d=ImageDraw.Draw(im)
        # A pulse identifies the real call control without activating it.
        radius=45+beat*46
        d.ellipse((361-radius,815+offset-radius,361+radius,815+offset+radius),outline=GREEN,width=3)
    elif t<18:
        local=t-13
        im=Image.new('RGBA',(720,1280),CREAM); d=ImageDraw.Draw(im)
        text(d,(48,85),'YOUR',78,bold=True)
        text(d,(48,191),'CIRCLE.',94,bold=True)
        text(d,(52,330),'A few familiar people. Always close.',23,fill=GREEN)
        image_panel(im,asset('mobile-contacts'),(88,414+int((1-ease(local/.6))*80),544,736),24,1.02)
    elif t<21:
        local=t-18
        rings(d,(360,573),local,(66,123,84,95),425,4)
        # Code-drawn lock motif, with no substituted logo.
        d.arc((290,434,430,586),180,360,fill=MINT,width=11)
        d.rounded_rectangle((265,505,455,678),radius=28,fill=MINT)
        d.ellipse((350,559,370,579),fill=INK)
        d.line((360,571,360,609),fill=INK,width=8)
        text(d,(360,798),'YOUR CONTACTS.',43,fill=CREAM,bold=True,anchor='mm')
        text(d,(360,869),'ON YOUR DEVICE.',43,fill=CREAM,bold=True,anchor='mm')
    else:
        local=t-21
        im=Image.new('RGBA',(720,1280),GREEN); d=ImageDraw.Draw(im)
        rings(d,(360,530),local,(240,245,226,65),385,4)
        im.alpha_composite(logo(182),(269,417))
        text(d,(360,709),'monotap.',77,fill=CREAM,bold=True,anchor='mm')
        text(d,(360,834),'Keep your people close.',29,fill=CREAM,anchor='mm')
        d.rounded_rectangle((107,995,613,1090),radius=48,fill=CREAM)
        text(d,(337,1040),'Open Monotap',30,fill=INK,bold=True,anchor='mm')
        arrow(d,(526,1026),27,INK,4)
        text(d,(360,1176),'monotapv2.pages.dev',24,fill=CREAM,anchor='mm')
    # Branded timing line; useful motion cue without frenetic flashing.
    d=ImageDraw.Draw(im)
    d.rectangle((0,1266,720*t/24,1279),fill=MINT)
    return im.convert('RGB')

def soundtrack(duration, kind):
    sr=48000
    n=int(duration*sr)
    result=np.zeros(n,dtype=np.float64)
    time=np.arange(n)/sr
    # Original four-chord ambient bed, with a measured electronic rhythm.
    chords=[[130.81,164.81,196],[110,130.81,164.81],[87.31,110,130.81],[98,123.47,146.83]]
    segment=4 if kind=='ad' else 7
    for start in np.arange(0,duration,segment):
        freqs=chords[int(start/segment)%4]
        length=min(segment,duration-start); count=int(length*sr)
        local=np.arange(count)/sr
        env=np.minimum(1,local/1.4)*np.minimum(1,(length-local)/1.4)
        pad=sum(np.sin(2*np.pi*f*local)+.25*np.sin(2*np.pi*(f*2+.15)*local) for f in freqs)/len(freqs)
        result[int(start*sr):int(start*sr)+count]+=pad*env*.07
    spacing=.5 if kind=='ad' else 1.0
    for i,start in enumerate(np.arange(0,duration-.1,spacing)):
        count=min(int(.35*sr),n-int(start*sr)); local=np.arange(count)/sr
        freq=[523.25,659.25,783.99,987.77,783.99,659.25][i%6]
        tone=np.sin(2*np.pi*freq*local)*np.exp(-local*18)*.14
        result[int(start*sr):int(start*sr)+count]+=tone
        if kind=='ad':
            kick=np.sin(2*np.pi*(55*local+6*(1-np.exp(-local*30))))*np.exp(-local*22)*.28
            result[int(start*sr):int(start*sr)+count]+=kick
    if kind=='tutorial':
        starts=np.cumsum([0]+[s[0] for s in STEPS[:-1]])
        for i,start in enumerate(starts):
            path=OUT/f'voice-{i}.wav'
            if not path.exists(): continue
            with wave.open(str(path),'rb') as wav:
                raw=np.frombuffer(wav.readframes(wav.getnframes()),dtype=np.int16).astype(float)/32768
                if wav.getnchannels()>1: raw=raw.reshape(-1,wav.getnchannels()).mean(axis=1)
                oldsr=wav.getframerate()
            newlen=int(len(raw)*sr/oldsr)
            voice=np.interp(np.linspace(0,len(raw)-1,newlen),np.arange(len(raw)),raw)
            offset=int((start+.3)*sr)
            voice=voice[:min(len(voice),n-offset)]
            result[offset:offset+len(voice)]+=voice*.7
    result*=np.minimum(1,time/.4)*np.minimum(1,(duration-time)/1)
    stereo=np.column_stack([result,result*.98])
    path=OUT/f'{kind}-soundtrack.wav'
    with wave.open(str(path),'wb') as wav:
        wav.setnchannels(2); wav.setsampwidth(2); wav.setframerate(sr)
        wav.writeframes((np.clip(stereo,-.95,.95)*32767).astype(np.int16).tobytes())
    return path

def render(kind, width, height, duration, renderer):
    audio=soundtrack(duration,kind)
    filename='monotap-walkthrough.mp4' if kind=='tutorial' else 'monotap-motion-ad.mp4'
    output=OUT/filename
    ffmpeg=imageio_ffmpeg.get_ffmpeg_exe()
    command=[ffmpeg,'-hide_banner','-loglevel','error','-y','-f','rawvideo','-vcodec','rawvideo','-pix_fmt','rgb24','-s',f'{width}x{height}','-r',str(FPS),'-i','-','-i',str(audio),'-c:v','libx264','-preset','fast','-crf','19','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart','-t',str(duration),str(output)]
    process=subprocess.Popen(command,stdin=subprocess.PIPE)
    moments=[8,16,23,29,37,43] if kind=='tutorial' else [2,5.5,10,15,19.5,22.5]
    posters=[]
    for frame in range(int(duration*FPS)):
        t=frame/FPS
        im=renderer(t)
        process.stdin.write(im.tobytes())
        for j,moment in enumerate(moments):
            if frame==round(moment*FPS):
                im.save(OUT/f'{kind}-scene-{j+1}.png')
                posters.append(im.copy())
        if frame% (FPS*5)==0: print(f'{kind}: {t:.0f}/{duration}s',flush=True)
    process.stdin.close()
    if process.wait()!=0: raise RuntimeError(f'{kind} encoding failed')
    renderer(2 if kind=='ad' else 17).save(OUT/f'{kind}-poster.png')
    tw,th=(426,240) if kind=='tutorial' else (240,426)
    contact=Image.new('RGB',(tw*3,th*2),CREAM)
    for j,shot in enumerate(posters): contact.paste(shot.resize((tw,th),Image.Resampling.LANCZOS),((j%3)*tw,(j//3)*th))
    contact.save(OUT/f'{kind}-contact-sheet.png')
    metadata={'file':filename,'width':width,'height':height,'durationSeconds':duration,'fps':FPS,'videoCodec':'h264','pixelFormat':'yuv420p','audioCodec':'aac','bytes':output.stat().st_size}
    print(json.dumps(metadata),flush=True)
    return metadata

if __name__=='__main__':
    parser=argparse.ArgumentParser(); parser.add_argument('--only',choices=['tutorial','ad']); args=parser.parse_args()
    outputs=[]
    if args.only!='ad': outputs.append(render('tutorial',1280,720,TUTORIAL_DURATION,tutorial))
    if args.only!='tutorial': outputs.append(render('ad',720,1280,24,ad))
    (OUT/'video-metadata.json').write_text(json.dumps(outputs,indent=2))
