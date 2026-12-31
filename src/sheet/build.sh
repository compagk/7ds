#!/bin/sh
# Builds the hosted character builder (../../builder/index.html, with accounts) and index.html (Claude artifact build, no accounts).
# The hosted one asks for its pictures (../../assets/art) and the Supabase library (../../vendor) as it needs them, so it
# opens fast; the artifact build has to be one file and carries the pictures inside. Both pictures are the same: checked here.
cd "$(dirname "$0")"
python3 -I - <<'PY'
import json,re,base64
app=open('app.js').read();cloud=open('cloud.js').read();art=open('art.js').read()
assert app.count('/*CLOUD*/')==1
code=lambda pics,a:'<script>'+open('data.js').read()+'\n'+open('islands.js').read()+'\n'+pics+'\n'+open('emblems.js').read()+'\n'+a+'</script></body></html>'
withc=app.replace('/*CLOUD*/',cloud)
head=open('head.html').read()
open('index.html','w').write(head+code(art,withc))
pics=json.loads(re.fullmatch(r'const ART=(\{.*\});?\s*',art,re.S).group(1)); links={}
for k,v in pics.items():
    name=re.sub(r'[^a-z0-9]+','-',k.lower())+'.jpg'
    assert open('../../assets/art/'+name,'rb').read()==base64.b64decode(v.split(',',1)[1]),f'assets/art/{name} is not the picture in art.js'
    links[k]='../assets/art/'+name
h=head.replace('</style>','</style>\n<script src="../campaigns/js/look.js"></script>',1) # a sheet inside a campaign wears the campaign's colors
assert h.count('</head>')==1
h=h.replace('</head>','<script src="../vendor/supabase.js"></script>\n</head>')
open('../../builder/index.html','w').write(h+code('const ART='+json.dumps(links)+';',withc))
print('built')
PY
