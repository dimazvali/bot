import os,json
from pathlib import Path
os.chdir(Path(__file__).resolve().parents[1])
icons={
'walk':'<path d="M5 17Q4 15 8 12Q12 8 16 12Q21 17 18 19Q16 21 12 19Q6 21 5 17Z"/><ellipse cx="4" cy="9" rx="1.3" ry="2"/><ellipse cx="20" cy="9" rx="1.3" ry="2"/><ellipse cx="9" cy="5" rx="1.4" ry="2.2"/><ellipse cx="15" cy="5" rx="1.4" ry="2.2"/>',
'run':'<path d="M5 5l7 7-7 7m8-14 7 7-7 7"/>',
'bark':'<path d="M2 14h3l6 4V6l-6 4H2zM15 8q4 4 0 8M18 4q8 8 0 16"/>',
'sniff':'<path d="M4 12Q1 5 12 6Q23 5 20 12L15 17Q12 20 9 17ZM7 11l3 3m7-3-3 3m-2 4v3"/>',
'help':'<path d="M12 20L4 12C-2 4 8 1 12 7C16 1 26 4 20 12Z"/>',
'alert':'<path d="M12 3L2 20H22ZM12 9v5m0 3v.1"/>',
'eye':'<path d="M2 12Q12 -2 22 12Q12 26 2 12Z"/><circle cx="12" cy="12" r="3"/>',
'end_turn':'<path d="M3 12h16m-6-6 6 6-6 6M21 4v16"/>',
'exit':'<path d="M12 3H4v18h8M9 12h13M17 7l5 5-5 5"/>',
'ap':'<path d="M14 2L4 14h6l-1 8 11-13h-7Z"/>',
'lock':'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 4v3"/>',
'restart':'<path d="M3 4v6h6M3 10A9 9 0 1 1 5 18"/>'}
for k,v in icons.items():Path('ui/'+k+'.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+v+'</svg>')
m=json.load(open('design/sololaki.json'))
out=['<svg xmlns="http://www.w3.org/2000/svg" width="1130" height="930" viewBox="0 0 1130 930" font-family="DejaVu Sans,sans-serif"><rect width="100%" height="100%" fill="#132e32"/>']
def txt(x,y,s,size=15,c='#fff5d9',anchor='start',weight=500):out.append(f'<text x="{x}" y="{y}" font-size="{size}" fill="{c}" font-weight="{weight}" text-anchor="{anchor}">{s}</text>')
def pt(x,z):return 70+x*32,113+z*32
def rect(x,y,c):out.append(f'<rect x="{x-15}" y="{y-15}" width="30" height="30" rx="4" fill="{c}"/>')
def dot(x,y,c,s):
 out.append(f'<circle cx="{x}" cy="{y}" r="13" fill="{c}" stroke="#132e32" stroke-width="2"/>');txt(x,y+5,s,14,'#132e32','middle',800)
txt(53,51,'СОЛОЛАКИ    /    Вывести стаю',28,weight=800);txt(1077,49,'01    •    24 × 24 м',17,'#a8ccc2','end')
for z,row in enumerate(m['grid']):
 for x,t in enumerate(row):rect(*pt(x,z),['#396164','#8d9c86','#be704b'][t])
 txt(33,pt(0,z)[1]+5,str(z),13,'#aed1c8','middle');txt(pt(z,0)[0],86,str(z),13,'#aed1c8','middle')
for ex in m['exits']:
 for cell in ex['cells']:
  x,y=pt(*cell);rect(x,y,'#60e3ae' if ex['id']!='door' else '#ddbcf2');txt(x,y+5,{'arch':'1','alley':'2','door':'3'}[ex['id']],15,'#163333','middle',800)
for patrol in m['patrols'].values():
 pts=' '.join(str(x)+','+str(y) for x,y in [pt(*a) for a in patrol+[patrol[0]]])
 out.append(f'<polyline points="{pts}" fill="none" stroke="#ffac72" stroke-width="3" stroke-dasharray="6 5"/>')
actors=[('#73b6ff','Б','Бублик'),('#ff8173','Н','Нана'),('#ffe16d','Г','Гела'),('#ffac72','A','Патруль A'),('#ffac72','B','Патруль B'),('#eeddda','И','Нинико'),('#a3cfc3','К','Кошка')]
for i,(a,(c,l,n)) in enumerate(zip(m['actors'],actors)):
 dot(*pt(*a['cell']),c,l);dot(869,137+i*39,c,l);txt(895,142+i*39,n,16)
txt(854,98,'УЧАСТНИКИ',14,'#a8ccc2',weight=800)
for i,(c,n) in enumerate([('#60e3ae','1    Арка'),('#60e3ae','2    Переулок'),('#ddbcf2','3    Подъезд')]):
 txt(854,477+i*36,n,18,c,weight=700)
txt(854,433,'ВЫХОДЫ',14,'#a8ccc2',weight=800);txt(854,586,'Подъезд открывает',15);txt(854,607,'Нинико по просьбе Наны.',15)
txt(854,676,'ПРОХОДИМОСТЬ',14,'#a8ccc2',weight=800)
for i,(c,n) in enumerate([('#396164','Можно пройти'),('#8d9c86','Низкая преграда'),('#be704b','Закрывает обзор')]):
 rect(869,718+43*i,c);txt(895,723+43*i,n,15)
txt(54,899,'X  →      Z  ↓          •          Пунктиром показаны маршруты патрулей.',14,'#a8ccc2')
Path('design/map.svg').write_text(''.join(out)+'</svg>')
