import urllib.request,urllib.parse,re,json,sys,time,os,hashlib,threading
UA={'User-Agent':'lit-map/0.1 (research script)','Accept':'*/*'}
os.makedirs('cache',exist_ok=True)
def get(u,tries=4,h={},delay=0.15):
    f='cache/'+hashlib.sha1(u.encode()).hexdigest()
    if os.path.exists(f): return open(f,encoding='utf8').read()
    for i in range(tries):
        try:
            s=urllib.request.urlopen(urllib.request.Request(u,headers={**UA,**h}),timeout=60).read().decode('utf8','replace')
            open(f,'w',encoding='utf8').write(s); time.sleep(delay); return s
        except urllib.error.HTTPError as e:
            if e.code in(404,400): open(f,'w').write(''); return ''
            time.sleep(5*(i+1))
        except Exception as e: time.sleep(3*(i+1))
    return None
