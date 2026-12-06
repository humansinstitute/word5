"""Production MainActivity tap regression; disposable emulator/debug identity only.
Reads public recap API. Default stops before confirmation; optional fixture cancels
the actual signer bridge before any upload or post. Never use a real Amber install.
Seed a disposable public owner in the debug app's identity preferences first.
"""
import argparse, pathlib, subprocess, os, re, time, xml.etree.ElementTree as ET
p=argparse.ArgumentParser();p.add_argument('--serial',required=True);p.add_argument('--out',required=True);p.add_argument('--signer-cancel',action='store_true');p.add_argument('--long-draft',action='store_true');p.add_argument('--login-fixture',action='store_true');args=p.parse_args()
assert args.serial.startswith('emulator-'), 'Disposable emulator required'
out=pathlib.Path(args.out);out.mkdir(parents=True,exist_ok=True)
adb=str(pathlib.Path(os.environ.get('ANDROID_HOME',pathlib.Path.home()/'Library/Android/sdk'))/'platform-tools/adb')
def run(*a):return subprocess.check_output([adb,'-s',args.serial,*a])
def capture(name):
    run('shell','uiautomator','dump','/sdcard/recap-main.xml');data=run('shell','cat','/sdcard/recap-main.xml');(out/(name+'.xml')).write_bytes(data);(out/(name+'.png')).write_bytes(run('exec-out','screencap','-p'));return ET.fromstring(data)
def swipe():
    size=run('shell','wm','size').decode().strip().splitlines()[-1].split(':')[-1].strip();w,h=map(int,size.split('x'));run('shell','input','swipe','12',str(h//2),'12',str(h//6),'200')
def find(t,label):return next((n for n in t.iter('node') if n.get('text','').casefold()==label.casefold() or n.get('content-desc')==label),None)
def tap(t,label):
    n=find(t,label);assert n is not None,'Missing '+label
    x,y,x2,y2=map(int,re.findall(r'\d+',n.get('bounds')));assert x2>x and y2>y,'Zero-size target '+label
    run('shell','input','tap',str((x+x2)//2),str((y+y2)//2));time.sleep(.25)
if args.login_fixture:
    assert args.signer_cancel, 'Login requires the disposable signer check'
    run('shell','am','force-stop','ai.otherstuff.word5.visualreview')
    subprocess.run([adb,'-s',args.serial,'shell',"run-as ai.otherstuff.word5.visualreview sh -c 'cat > shared_prefs/identity.xml'"],input=b'<map/>',check=True)
run('shell','am','force-stop','ai.otherstuff.word5.visualreview')
run('shell','am','start','-W','-n','ai.otherstuff.word5.visualreview/ai.otherstuff.word5.MainActivity')
for i in range(15):
    t=capture('entry')
    if find(t,'Your year in Word5 →') is not None:break
    time.sleep(1)
tap(t,'Your year in Word5 →')
if args.login_fixture:
    t=capture('guest-recap');tap(t,'Login with Amber');t=capture('login-signer')
    assert find(t,'Disposable NIP-55 signer · get_public_key') is not None
    tap(t,'Connect disposable account');time.sleep(1);t=capture('backup-signer')
    assert any('Requested kind 27235' in n.get('text','') for n in t.iter('node')), 'Automatic restore did not invoke actual signer bridge'
    tap(t,'Cancel signer request')
    print('PASS guest recap → actual signer login → encrypted restore approval/cancellation',flush=True)
for i in range(20):
    t=capture('story')
    if find(t,'Next →') is not None:break
    time.sleep(1)
for i in range(6):
    if find(t,'Next →') is None:
        swipe();t=capture('nav-'+str(i))
    tap(t,'Next →');t=capture('slide-'+str(i+2))
if args.long_draft:
    field=next((n for n in t.iter('node') if n.get('class')=='android.widget.EditText'),None)
    if field is None:
        swipe();t=capture('field-scroll');field=next(n for n in t.iter('node') if n.get('class')=='android.widget.EditText')
    x,y,x2,y2=map(int,re.findall(r'\d+',field.get('bounds')));run('shell','input','tap',str((x+x2)//2),str((y+y2)//2))
    run('shell','input','text','%s'.join(['Long%sedited%spublic%srecap%stext.']*25));t=capture('keyboard-edited')
for i in range(4):
    if find(t,'Post recap to Nostr…') is not None:break
    swipe();t=capture('share-scroll-'+str(i))
tap(t,'Post recap to Nostr…');t=capture('confirmation')
n=find(t,'Confirm upload and post')
assert n is not None, 'Inert production tap: confirmation action is absent from MainActivity viewport'
x,y,x2,y2=map(int,re.findall(r'\d+',n.get('bounds')))
assert x2>x and y2>y,'Inert production tap: confirmation action has zero visible bounds'
print('PASS production MainActivity initial tap displays visible confirmation',flush=True)

if args.signer_cancel:
    # Only the opt-in fixture APK is allowed. Its signer activity never signs or uploads.
    info=run('shell','dumpsys','package','com.greenart7c3.nostrsigner').decode()
    assert 'ai.otherstuff.word5.testsigner.SignerActivity' in info, 'Disposable signer fixture required'
    tap(t,'Confirm upload and post')
    t=capture('signer-launched')
    assert find(t,'Disposable NIP-55 signer · sign_event') is not None, 'No actual signer activity launched'
    assert any('Requested kind 24242' in n.get('text','') for n in t.iter('node')), 'Wrong signer request'
    tap(t,'Cancel signer request');t=capture('signer-returned')
    for i in range(4):
        if any('Recap not confirmed:' in n.get('text','') for n in t.iter('node')):break
        swipe();t=capture('return-scroll-'+str(i))
    assert any('Amber cancelled' in n.get('text','') for n in t.iter('node')), 'Signer cancellation did not produce recap feedback'
    assert find(t,'Retry recap…') is not None, 'Retry missing after actual signer return'
    tap(t,'Retry recap…');t=capture('retry-confirmation');tap(t,'Confirm upload and post');t=capture('retry-signer')
    assert find(t,'Cancel signer request') is not None, 'Actual signer retry did not launch'
    tap(t,'Cancel signer request')
    print('PASS actual production confirmation → NIP-55 activity → cancellation/resume → explicit retry',flush=True)
