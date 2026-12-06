"""Check local links and basic document structure in the published Pages directory."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote

root=Path(__file__).resolve().parents[1]/'docs'
class Page(HTMLParser):
    def __init__(self):
        super().__init__();self.links=[];self.ids=[];self.h1=0
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if 'id' in a:self.ids.append(a['id'])
        if tag=='h1':self.h1+=1
        for key in ('href','src'):
            if a.get(key):self.links.append(a[key])

errors=[]
for path in root.rglob('*.html'):
    parsed=Page();parsed.feed(path.read_text())
    if len(parsed.ids)!=len(set(parsed.ids)):errors.append(f'{path}: duplicate ids')
    # Existing disclosure is intentionally a legal section headed by h2.
    if path.parent.name!='disclosure' and parsed.h1!=1:errors.append(f'{path}: expected one h1')
    for link in parsed.links:
        p=urlsplit(link)
        if p.scheme or p.netloc or not p.path:continue
        target=root/unquote(p.path).lstrip('/') if p.path.startswith('/') else path.parent/unquote(p.path)
        if target.is_dir():target=target/'index.html'
        if not target.exists():errors.append(f'{path.relative_to(root)}: missing {link}')
assert not errors,'\n'.join(errors)
print(f'Passed: links, page headings and unique IDs across {len(list(root.rglob("*.html")))} pages.')
