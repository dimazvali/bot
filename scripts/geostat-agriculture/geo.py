import pymupdf,re
NUM=re.compile(r'^\(?-?\d[\d.,]*\*{0,3}\)?$|^(\.\.\.|…|-|–|x|X|\.\.)$')
def words(pg):
    out=[]
    for x0,y0,x1,y1,t,*_ in pg.get_text('words'):
        if y0>812 and y0>pg.rect.height*0.96: continue
        out.append([x0,y0,x1,y1,t])
    return out
def lines(ws,tol=4.5):
    ws=sorted(ws,key=lambda w:((w[1]+w[3])/2,w[0])); L=[]
    for w in ws:
        c=(w[1]+w[3])/2
        if L and abs(L[-1][0]-c)<=tol: L[-1][1].append(w)
        else: L.append([c,[w]])
    for l in L: l[1].sort(key=lambda w:w[0])
    return L
def merge(ws):
    out=[]
    for w in ws:
        w=list(w)
        if out and re.fullmatch(r'\d{3}([.,]\d+)?\*?',w[4]) and re.fullmatch(r'-?\d{1,3}( \d{3})*',out[-1][4]) and 0<=w[0]-out[-1][2]<5:
            out[-1][2]=w[2]; out[-1][4]+=' '+w[4]
        else: out.append(w)
    return out
