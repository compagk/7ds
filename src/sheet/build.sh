#!/bin/sh
# Builds the hosted character builder (../../builder/index.html, with accounts) and index.html (Claude artifact build, no accounts).
cd "$(dirname "$0")"
python3 -I - <<'PY'
app=open('app.js').read();cloud=open('cloud.js').read()
assert app.count('/*CLOUD*/')==1
parts=lambda a:open('head.html').read()+'<script>'+open('data.js').read()+'\n'+open('islands.js').read()+'\n'+open('art.js').read()+'\n'+open('emblems.js').read()+'\n'+a+'</script></body></html>'
withc=app.replace('/*CLOUD*/',cloud)
open('index.html','w').write(parts(withc))
vend='<script>/* @supabase/supabase-js 2.120.1, MIT License, https://github.com/supabase/supabase-js */\n'+open('vendor-supabase.js').read()+'\n</script>\n'
h=open('head.html').read()
h=h.replace('</style>','</style>\n<script src="../campaigns/js/look.js"></script>',1) # a sheet inside a campaign wears the campaign's colors
out=(h.replace('</head>',vend+'</head>',1) if '</head>' in h else vend+h)+'<script>'+open('data.js').read()+'\n'+open('islands.js').read()+'\n'+open('art.js').read()+'\n'+open('emblems.js').read()+'\n'+withc+'</script></body></html>'
open('../../builder/index.html','w').write(out)
print('built')
PY
