import sys; sys.path.insert(0,'..')
from common import *; from excl import EXCL
import collections
W=json.load(open('wd2.json',encoding='utf8')); N={a['q']:a for a in W['authors']}
ex={a['q'] for a in W['authors'] if a['n'].get('en') in EXCL}
def clean(p):
    p=p.replace('︠','').replace('︡','').replace('ʻ','').replace('̕','')
    p=re.sub(r'\[?(u\.? ?a\.?|etc\.?|i pozostałe|і \. ?і)\]?','',p); p=re.sub(r'[\[\]?():;]','',p); return re.sub(r'\s+',' ',p).strip(' ,.=/').strip()
if __name__=='__main__':
    c=collections.Counter(); cc=collections.defaultdict(collections.Counter)
    for l in open('matched.jsonl',encoding='utf8'):
        r=json.loads(l)
        if not set(r['m'])-ex: continue
        if not r['pl']: c['∅']+=1
        for p in r['pl']:
            k=clean(p); c[k]+=1; cc[k][r['cc']]+=1
    print(len(c)); print(' ; '.join(f'{k} {v}' for k,v in c.most_common(700)))
