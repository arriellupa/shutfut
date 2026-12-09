#!/usr/bin/env python3
"""
תצוגה מקדימה: אורז דף מ-public/ לקובץ HTML יחיד (CSS, JS, גופנים ותמונות בתוכו)
כדי להציג אותו כ-Artifact. האתר החי לא משתמש בקובץ הזה.

שימוש: python3 tools/preview.py public/index.html out.html
"""
import base64, mimetypes, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent / 'public'
MIME = {'.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml'}

def data_uri(rel):
    p = ROOT / rel.lstrip('/')
    return f"data:{MIME.get(p.suffix, mimetypes.guess_type(p.name)[0])};base64,{base64.b64encode(p.read_bytes()).decode()}"

def main():
    src, out = sys.argv[1], sys.argv[2]
    args = sys.argv[3:]
    link_en = args[args.index('--link-en') + 1] if '--link-en' in args else None
    link_he = args[args.index('--link-he') + 1] if '--link-he' in args else None
    html = pathlib.Path(src).read_text(encoding='utf-8')

    lang = re.search(r'<html lang="(\w+)" dir="(\w+)"', html)
    title = re.search(r'<title>.*?</title>', html, re.S).group(0)
    body = re.search(r'<body>(.*)</body>', html, re.S).group(1)

    css = (ROOT / 'assets/css/site.css').read_text(encoding='utf-8')
    css = re.sub(r'url\("\.\./(fonts/[^"]+)"\)', lambda m: f'url("{data_uri("assets/" + m.group(1))}")', css)
    js = (ROOT / 'assets/js/site.js').read_text(encoding='utf-8')

    # הדף בתצוגה המקדימה: אין שרת, אז הטופס מציג הסבר במקום לשלוח
    body = body.replace('<script src="/assets/js/site.js" defer></script>', '')
    body = re.sub(r'(src|href)="(/assets/img/[^"]+)"', lambda m: f'{m.group(1)}="{data_uri(m.group(2))}"', body)
    body = re.sub(r'srcset="([^"]+)"', lambda m: 'srcset="' + ', '.join(
        f'{data_uri(part.split()[0])} {part.split()[1]}' for part in m.group(1).split(', ')) + '"', body)
    if link_en: body = body.replace('href="/en/"', f'href="{link_en}"')
    if link_he: body = body.replace('href="/"', f'href="{link_he}"')
    body = body.replace('href="/privacy/"', 'href="https://www.eliazdanos.co.il" target="_blank" rel="noopener"')
    body = body.replace('href="/en/privacy/"', 'href="https://www.eliazdanos.co.il" target="_blank" rel="noopener"')

    he = lang.group(1) == 'he'
    note = ('תצוגה מקדימה של האתר. באתר החי הטופס שולח את ההודעה למייל המשרד ושומר אותה בממשק הניהול.'
            if he else 'Preview of the site. On the live site the form emails the message and saves it in the admin.')
    preview_js = """
window.YPK_PREVIEW = true;
document.documentElement.lang = '%s'; document.documentElement.dir = '%s';
""" % (lang.group(1), lang.group(2))

    search = ('<meta name="claude:search" content="אתר בעברית של משרד עורכי דין על רישום שותפויות בפנקס השותפויות: '
              'מהי שותפות רשומה, מה קובעת פקודת השותפויות, ההנחיות החדשות של רשות התאגידים עם ספירה לאחור וציר זמן עד המועד האחרון, '
              'עדכון מע״מ אחרי הרישום, השירות של המשרד, שאלות נפוצות וטופס להשארת הודעה. דף נחיתה כחול-זהב בסגנון משפטי.">')
    out_html = f"""{title}
{search}
<meta name="claude:viewport-fit-sides" content="cover">
<style>
{css}
.pv-note {{ background: var(--navy); color: var(--on-navy); font-size: .9rem; text-align: center; padding: 8px max(16px, env(safe-area-inset-right, 0px)) 8px max(16px, env(safe-area-inset-left, 0px)); }}
</style>
<script>{preview_js}</script>
<div class="pv-note" dir="{lang.group(2)}" lang="{lang.group(1)}">{note}</div>
<div dir="{lang.group(2)}" lang="{lang.group(1)}">
{body}
</div>
<script>
{js}
</script>
"""
    # עמוד נוסף ב-Artifact מוגש בלי שלד, ולכן צריך מסמך מלא
    if '--full' in args:
        out_html = (f'<!doctype html>\n<html lang="{lang.group(1)}" dir="{lang.group(2)}">\n<head>\n<meta charset="utf-8">\n'
                    f'<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
                    f'<style>:root{{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}}body{{margin:0}}</style>\n'
                    f'</head>\n<body>\n{out_html}\n</body>\n</html>\n')
    pathlib.Path(out).write_text(out_html, encoding='utf-8')
    print(out, round(len(out_html) / 1024), 'KB')

if __name__ == '__main__':
    main()
