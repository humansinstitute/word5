"""No-network native recap regression. Requires an isolated, disposable emulator."""
import argparse, pathlib, subprocess, time, shutil, os, re, xml.etree.ElementTree as ET
p=argparse.ArgumentParser();p.add_argument('--stale-only',action='store_true');p.add_argument('--serial',required=True);p.add_argument('--out',required=True);args=p.parse_args()
out=pathlib.Path(args.out);out.mkdir(parents=True,exist_ok=True)
adb=shutil.which('adb') or str(pathlib.Path(os.environ.get('ANDROID_HOME',pathlib.Path.home()/'Library/Android/sdk'))/'platform-tools/adb')
def run(*a):return subprocess.check_output([adb,'-s',args.serial,*a])
pkg='ai.otherstuff.word5.visualreview'
run('shell','am','force-stop',pkg)
run('shell','am','start','-W','-n',pkg+'/ai.otherstuff.word5.AnniversaryReviewActivity','--ez','stale','true')
time.sleep(1)
run('shell','uiautomator','dump','/sdcard/recap-fixture.xml')
xml=run('shell','cat','/sdcard/recap-fixture.xml');(out/'stale-result-recap.xml').write_bytes(xml)
(out/'stale-result-recap.png').write_bytes(run('exec-out','screencap','-p'))
texts=[n.get('text','') for n in ET.fromstring(xml).iter('node')]
assert 'Your year in Word5' in texts, 'Recap did not open'
assert not any('Posted to Nostr' in s and 'daily result' in s for s in texts), 'Daily result success leaked into recap before recap confirmation'
print('PASS: daily-result status does not imply recap was shared',flush=True)
if args.stale_only: raise SystemExit(0)

def capture(name):
    time.sleep(.3)
    run('shell','uiautomator','dump','/sdcard/recap-fixture.xml')
    data=run('shell','cat','/sdcard/recap-fixture.xml');(out/(name+'.xml')).write_bytes(data)
    (out/(name+'.png')).write_bytes(run('exec-out','screencap','-p'))
    return ET.fromstring(data)
def labels(tree):return [n.get('text','') for n in tree.iter('node')]
def click(tree,label):
    for n in tree.iter('node'):
        if n.get('text')==label:
            x,y,x2,y2=map(int,re.findall(r'\d+',n.get('bounds')))
            run('shell','input','tap',str((x+x2)//2),str((y+y2)//2));return
    raise AssertionError('Missing '+label)
for mode in ['upload','amber','timeout','relay','cancel']:
    run('shell','am','force-stop',pkg)
    run('shell','am','start','-W','-n',pkg+'/ai.otherstuff.word5.AnniversaryReviewActivity','--ez','stale','true','--es','failure',mode)
    t=capture(mode+'-ready');click(t,'Post recap to Nostr…');t=capture(mode+'-confirm')
    assert 'Post public recap?' in labels(t)
    assert not any('Relay acceptance confirmed' in x for x in labels(t))
    click(t,'Close');t=capture(mode+'-dismissed')
    assert not any('Recap not confirmed:' in x for x in labels(t)), 'Dismissing confirmation performed a write'
    click(t,'Post recap to Nostr…');t=capture(mode+'-confirm-again');click(t,'Confirm upload and post')
    t=capture(mode+'-failure')
    # Feedback may be below the fold on small displays.
    run('shell','input','swipe','500','1900','500','800','250');t=capture(mode+'-status')
    if mode=='cancel':
        assert any('Waiting for relay acceptance' in x for x in labels(t))
        click(t,'Cancel');t=capture(mode+'-cancelled')
        assert any('Recap sharing cancelled' in x for x in labels(t))
        continue
    assert any(('timed out' if mode=='timeout' else 'Recap not confirmed:') in x for x in labels(t)), labels(t)
    assert not any('Relay acceptance confirmed' in x for x in labels(t))
    click(t,'Retry recap…');t=capture(mode+'-retry-confirm');click(t,'Confirm upload and post');t=capture(mode+'-success')
    assert any('Relay acceptance confirmed for this recap' in x for x in labels(t)), labels(t)
    assert 'View recap post' in labels(t), 'Success did not expose recap event link'
print('PASS: explicit confirmation/dismissal, upload/Amber/timeout/relay failures, retry acceptance and cancellation; no public writes')
