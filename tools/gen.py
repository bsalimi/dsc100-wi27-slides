#!/usr/bin/env python3
"""Generate the Slidev mirror from the Claude Slides master decks.

Reads   ../src/main and ../src/sql   (project/ folders of the two Claude Slides artifacts)
Writes  slides/<deck>/<id>.html       transformed slide HTML (fragments -> data-click, images, SQL marks)
        decks/<deck>.css              the deck's own CSS
        lecNN.md                      one Slidev entry per lecture
        public/_blob/<id>.<ext>       images
        data/queries.json             every SQL block, with the static result shown on the master slide

Usage: python3 tools/gen.py [--notes]   (--notes keeps the speaker notes in the presenter view)
"""
import hashlib, html, json, os, re, shutil, sys
from bs4 import BeautifulSoup, NavigableString

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(HERE)
SRC = os.path.join(os.path.dirname(SITE), 'src')
BLOB_DIRS = ['/home/claude/dsc100/swarm', os.path.join(SITE, 'blobs-cache')]
NOTES = '--notes' in sys.argv
SETUP = {}
QUIZZES = []
NOTES_BY = {}
ACTIVITIES = {k: v for k, v in json.load(open(os.path.join(SITE, 'data', 'activities.json'))).items() if not k.startswith('_')}

DECKS = {
    'main': {'slug': 'ee987628-a511-4732-971a-d785132c3b92',
             'lectures': [(1, ['s1'], 'Why learn SQL in the AI era; the relational model'),
                          (2, ['s2'], 'What a table promises; first SQL queries'),
                          (3, ['s3', 's3b'], 'Joins')]},
    'sql': {'slug': '8ae469ff-d069-4ae4-bb9e-c362c0c2a31b',
            'lectures': [(4, ['s1'], 'Outer joins and NULL'),
                         (5, ['s2'], 'Aggregation and grouping'),
                         (6, ['s3', 's3b'], 'Subqueries'),
                         (7, ['s4'], 'Set operations')]},
}

# Lectures published on the site for now (data/hosted.json). Other lectures are not generated or built.
HOSTED = set(json.load(open(os.path.join(SITE, 'data', 'hosted.json')))['lectures'])
for _cfg in DECKS.values():
    _cfg['lectures'] = [l for l in _cfg['lectures'] if l[0] in HOSTED]
for _d in [d for d, c in DECKS.items() if not c['lectures']]:
    del DECKS[_d]

def _quiz_neighbors():
    import importlib.util
    spec = importlib.util.spec_from_file_location('questions_src', os.path.join(HERE, 'questions_src.py'))
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return {(it['deck'], it['anchor']) for it in mod.Q + mod.E if it['place'] in ('before', 'after')}
QUIZ_NEIGHBORS = _quiz_neighbors()

# Slides that build one practice table step by step: each later slide's runs start from the earlier slides' changes
CHAINS = [('main', ['l2-create', 'l2-insert', 'l2-change', 'l2-alter'])]

# Code that is not Pagila SQL: shown, never run (another company's schema, a graph query, a syntax template)
NORUN_SLIDES = {('main', 'm-silent'), ('main', 'dm-graph')}

SQL_START = re.compile(r'^\s*(--[^\n]*\n\s*)*(SELECT|WITH|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|BEGIN|EXPLAIN|TABLE|VALUES|SHOW|COMMIT|ROLLBACK|TRUNCATE|\()\b', re.I)
PSQL_SEP = re.compile(r'^-+(\+-+)*$')
# first line of a PostgreSQL plan as EXPLAIN prints it
PLAN_START = re.compile(r'^\s*(Index Only Scan|Index Scan|Seq Scan|Bitmap Heap Scan|Bitmap Index Scan|Hash Join|Hash|Nested Loop|Merge Join|'
                        r'Sort|Aggregate|HashAggregate|GroupAggregate|Limit|Result|Append|Unique|Subquery Scan|CTE Scan|'
                        r'Materialize|Gather|WindowAgg|Function Scan|Values Scan)\b')


def sniff_ext(data):
    if data[:8] == b'\x89PNG\r\n\x1a\n': return 'png'
    if data[:3] == b'\xff\xd8\xff': return 'jpg'
    if data[:4] == b'RIFF' and data[8:12] == b'WEBP': return 'webp'
    if data[:6] in (b'GIF87a', b'GIF89a'): return 'gif'
    head = data[:400].lstrip().lower()
    if head.startswith(b'<svg') or head.startswith(b'<?xml'): return 'svg'
    return None


def find_blob(bid):
    for d in BLOB_DIRS:
        if not os.path.isdir(d): continue
        for f in os.listdir(d):
            if f.startswith(f'blob_{bid}') or f.startswith(bid):
                return os.path.join(d, f)
    return None


def fragment_clicks(soup):
    """Map fragments to click numbers the way Claude Slides orders them:
    indexed fragments first (lowest index first, equal indexes together), then the rest in file order."""
    frags = soup.find_all(class_='fragment')
    idx = sorted({int(f['data-fragment-index']) for f in frags if f.has_attr('data-fragment-index')})
    rank = {v: i + 1 for i, v in enumerate(idx)}
    n = len(idx)
    for f in frags:
        if f.has_attr('data-fragment-index'):
            c = rank[int(f['data-fragment-index'])]
            del f['data-fragment-index']
        else:
            n += 1
            c = n
        f['class'] = [x for x in f['class'] if x != 'fragment']
        if not f['class']: del f['class']
        f['data-click'] = str(c)
    return n


def parse_psql(lines):
    """lines: header, separator, rows..., optional '(N rows)'. Returns (cols, rows, footer)."""
    cols = [c.strip() for c in lines[0].split('|')]
    rows, footer = [], None
    trailing = False
    for ln in lines[2:]:
        if ln.rstrip().endswith(';') or SQL_START.match(ln):
            trailing = True; break
        if re.match(r'^\(\d+ rows?\)$', ln.strip()):
            footer = ln.strip(); continue
        if not ln.strip(): continue
        rows.append([c.strip() for c in ln.split('|')])
    return cols, rows, footer, trailing


def set_pre_html(pre, new):
    # parse inside a <pre> so BeautifulSoup keeps whitespace-only runs (indents) as they are
    frag = BeautifulSoup('<pre>' + new + '</pre>', 'html.parser').pre
    pre.clear()
    for ch in list(frag.contents): pre.append(ch.extract())


def wrap_tail(pre, first_line, k):
    """Wrap the printed output at the end of a <pre> (starting at first_line) in span.lv-out."""
    h = pre.decode_contents()
    want = pre.get_text()
    want = want[want.rfind('\n' + first_line) + 1:] if ('\n' + first_line) in want else None
    if want is None: return False
    for pos in [i for i, ch in enumerate(h) if ch == '\n'][::-1]:
        tail = h[pos + 1:]
        if tail.count('<span') != tail.count('</span>'): continue
        if html.unescape(re.sub(r'<[^>]+>', '', tail)) == want:
            new = h[:pos + 1] + f'<span class="lv-out" data-out="{k}">' + tail + '</span>'
            set_pre_html(pre, new)
            return True
    return False


def transform(deck, sid, raw, blobs_needed, queries):
    soup = BeautifulSoup(raw, 'html.parser')
    sec = soup.find('section')
    notes = ''
    aside = sec.find('aside')
    if aside:
        notes = aside.get_text()
        aside.decompose()
    # a master slide that has its own question slide next to it (tools/questions_src.py, place before/after):
    # drop the slide's question box, so the question is asked once, on the question slide
    if (deck, sid) in QUIZ_NEIGHBORS:
        for box in sec.select('div.box.q'):
            box.decompose()
    clicks = fragment_clicks(sec)

    for img in sec.find_all('img'):
        m = re.match(r'^/_blob/([0-9a-f]+)$', img.get('src', ''))
        if m:
            bid = m.group(1)
            blobs_needed.add(bid)
            img['src'] = f'%BASE%_blob/{bid}'

    k = 0
    for pre in sec.find_all('pre'):
        cls = pre.get('class', [])
        if 'code' not in cls or 'seg' in cls: continue
        text = pre.get_text()
        if not SQL_START.match(text) or not pre.find(class_='sq-k'): continue
        k += 1
        q = {'deck': deck, 'slide': sid, 'k': k, 'mode': 'none', 'cls': ' '.join(cls)}
        lines = text.split('\n')
        # SQL deck style: query and psql output in one <pre>
        split_at = None
        for i in range(len(lines) - 1):
            if '|' in lines[i] or lines[i].strip():
                if PSQL_SEP.match(lines[i + 1].strip()) and i > 0 and lines[i - 1].rstrip().endswith(';'):
                    split_at = i; break
        if split_at is not None:
            sql = '\n'.join(lines[:split_at]).rstrip()
            cols, rows, footer, trailing = parse_psql(lines[split_at:])
            q.update(mode='psql', sql=sql, static={'cols': cols, 'rows': rows, 'footer': footer,
                                                    'nullHl': 'mk-hl' in str(pre)})
            # wrap the output part of the <pre> in a span the runtime can replace
            out_text = '\n'.join(lines[split_at:])
            pre_html = pre.decode_contents()
            # find where the output starts in the HTML: after the last ';' line break before header
            hdr = html.escape(lines[split_at], quote=False)
            pos = pre_html.rfind('\n' + hdr)
            if pos < 0:
                pos = pre_html.rfind('\n' + lines[split_at])
            if pos >= 0:
                new = pre_html[:pos + 1] + f'<span class="lv-out" data-out="{k}">' + pre_html[pos + 1:] + '</span>'
                set_pre_html(pre, new)
            else:
                q['mode'] = 'none'
            if trailing:
                q['mode'] = 'none'
        else:
            lines2 = text.rstrip().split('\n')
            last = max((i for i, l in enumerate(lines2) if l.rstrip().endswith(';')), default=len(lines2) - 1)
            q['sql'] = '\n'.join(lines2[:last + 1])
            if last < len(lines2) - 1:
                po = '\n'.join(lines2[last + 1:])
                q['printedOutput'] = po
                pmode = None
                if po.startswith('ERROR:'):
                    pmode, stat = 'error', {'error': po}
                elif re.fullmatch(r'[\w.\-]+(,\s*[\w.\-]+)*,?(\n[\w.\-]+(,\s*[\w.\-]+)*,?)*', po.strip()):
                    pl = [ln for ln in po.split('\n') if ln.strip()]
                    items = [x.strip() for x in ','.join(pl).split(',') if x.strip()]
                    pmode, stat = 'list', {'items': items, 'perLine': [len([x for x in ln.split(',') if x.strip()]) for ln in pl]}
                if pmode and wrap_tail(pre, lines2[last + 1], k):
                    q.update(mode=pmode, static=stat)
            ob = pre.find_parent(class_='outblk')
            tbl = None
            if ob is not None:
                for sib in pre.find_next_siblings():
                    if sib.name == 'table' and 'res' in sib.get('class', []):
                        tbl = sib; break
                    if sib.name == 'pre': break
            if tbl is None and len(sec.find_all('pre', class_='code')) == 1:
                # the slide's only query, with its result table in the block right after it (often revealed on a click)
                nxt = pre.find_next_sibling()
                if nxt is not None and nxt.name == 'div' and nxt.find('pre') is None:
                    cand = nxt.find('table', class_='res')
                    if cand is not None and len(nxt.find_all('table', class_='res')) == 1: tbl = cand
            if tbl is not None:
                hdr = [th.get_text().strip() for th in tbl.find_all('th')]
                numc = [('n' in th.get('class', [])) for th in tbl.find_all('th')]
                rows, rcls = [], []
                for tr in tbl.find_all('tr'):
                    tds = tr.find_all('td')
                    if not tds: continue
                    rows.append([td.get_text().strip() for td in tds])
                    rcls.append(' '.join(tr.get('class', [])))
                foot = None
                fp = tbl.find_next_sibling('p')
                if fp is not None and 'tfoot' in fp.get('class', []):
                    foot = fp.get_text().strip()
                    fp['data-outfoot'] = str(k)
                tbl['data-out'] = str(k)
                q.update(mode='table', static={'cols': hdr, 'numCols': numc, 'rows': rows,
                                               'rowCls': rcls, 'footer': foot})
            # a query followed by its EXPLAIN plan (label naming EXPLAIN, then a <pre> holding the plan):
            # Run shows the live plan in that <pre>
            if q['mode'] == 'none':
                plan = None
                for sib in pre.find_next_siblings():
                    if sib.name == 'pre':
                        if 'code' in sib.get('class', []) and PLAN_START.match(sib.get_text()):
                            plan = sib
                        break
                lab = plan.find_previous_sibling('p') if plan is not None else None
                if lab is not None and 'EXPLAIN' in lab.get_text():
                    plan['data-out'] = str(k)
                    q.update(mode='plan', static={'lines': plan.get_text().rstrip('\n').split('\n')})
        pre['data-q'] = str(k)
        if (re.search(r'\.\.\.|…', q.get('sql', '')) and '___' not in q.get('sql', '')) \
                or re.search(r'\[[A-Za-z ]+\]', q.get('sql', '')) or (deck, sid) in NORUN_SLIDES:
            pre['data-norun'] = '1'; q['norun'] = True
        out_el = sec.find(attrs={'data-out': str(k)}) if q['mode'] != 'none' else None
        if out_el is not None:
            q['hlTexts'] = sorted({x.get_text().strip() for x in out_el.find_all(class_='mk-hl')})
            if q['mode'] == 'psql':
                lc = {}
                for ln in out_el.decode_contents().split('\n'):
                    mh = re.fullmatch(r'\s*<span class="mk-hl">([^<]*\|[^<]*)</span>\s*', ln)
                    if mh:
                        lc[re.sub(r'\s+', ' ', html.unescape(mh.group(1)).replace('|', ' ').strip())] = 'mk-hl-row'
                        q['hlTexts'] = [t for t in q['hlTexts'] if '|' not in t]
                        continue
                    m = re.fullmatch(r'<span class="([\w-]+)">(.*)</span>', ln.strip())
                    if m and m.group(1) != 'mk-hl':
                        lc[re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', m.group(2))).replace('|', ' ').strip())] = m.group(1)
                q['lineCls'] = lc
        queries.append(q)

    curated = ACTIVITIES.get(f'{deck}/{sid}')
    if curated:
        quiz = {k: v for k, v in curated.items() if k != 'answerSql'}
        quiz['id'] = f'{deck}/{sid}'
        sec['data-quiz'] = json.dumps(quiz)
        QUIZZES.append({**curated, 'id': f'{deck}/{sid}', 'deck': deck, 'slide': sid,
                        **({'answerFrom': 'activities.json'} if curated.get('answerSql') else {})})
    # in-class questions: "... then vote" with (a)/(b)/... options -> poll; "Write it ..." -> SQL answer
    for box in ([] if curated else sec.select('.box.q')):
        bt = box.select_one('.boxt')
        head = bt.get_text(' ', strip=True) if bt else ''
        body = box.get_text(' ', strip=True)
        quiz = None
        # votes are question slides of their own now (tools/questions_src.py)
        if re.match(r'Write it', head):
            quiz = {'type': 'sql'}
        if quiz:
            quiz['id'] = f'{deck}/{sid}'
            sec['data-quiz'] = json.dumps(quiz)
            QUIZZES.append({**quiz, 'deck': deck, 'slide': sid})
            break
    for m in re.finditer(r'CREATE TEMP TABLE\s+(\w+)\s+AS\s+[^;]*;', notes):
        SETUP.setdefault(m.group(1), m.group(0))
    NOTES_BY[(deck, sid)] = notes
    sec['data-slide'] = sid
    return str(sec), notes, clicks


def main():
    for d in ['slides', 'decks', 'data', 'public/_blob']:
        os.makedirs(os.path.join(SITE, d), exist_ok=True)
    queries, blobs = [], set()
    lectures = []
    for deck, cfg in DECKS.items():
        src = os.path.join(SRC, deck)
        meta = json.load(open(os.path.join(src, 'deck.json')))
        order = meta['order']
        shutil.copy(os.path.join(src, 'deck.css'), os.path.join(SITE, 'decks', f'{deck}.css'))
        out_dir = os.path.join(SITE, 'slides', deck)
        if os.path.isdir(out_dir): shutil.rmtree(out_dir)
        os.makedirs(out_dir)
        starts = {v['start']: k for k, v in meta['sections'].items()}
        sec_of, cur = {}, None
        for sid in order:
            cur = starts.get(sid, cur)
            sec_of[sid] = cur
        for num, secs, title in cfg['lectures']:
            # slides the author hid in the master deck are skipped, like the master's presenter does
            ids = [s for s in order if sec_of[s] in secs and not re.match(r'<section\s+hidden\b', open(os.path.join(src, 'slides', f'{s}.html'), encoding='utf8').read().lstrip())]
            pages = []
            for sid in ids:
                raw = open(os.path.join(src, 'slides', f'{sid}.html'), encoding='utf8').read()
                out, notes, clicks = transform(deck, sid, raw, blobs, queries)
                open(os.path.join(out_dir, f'{sid}.html'), 'w', encoding='utf8').write(out)
                pages.append((sid, clicks, notes))
            lectures.append((num, deck, title, pages))

    # images
    missing = []
    have = {f.split('.')[0] for f in os.listdir(os.path.join(SITE, 'public', '_blob'))}
    for bid in sorted(blobs):
        if bid in have: continue
        p = find_blob(bid)
        if not p: missing.append(bid); continue
        data = open(p, 'rb').read()
        ext = sniff_ext(data) or 'png'
        open(os.path.join(SITE, 'public', '_blob', f'{bid}.{ext}'), 'wb').write(data)
    exts = {f.split('.')[0]: f.split('.')[1] for f in os.listdir(os.path.join(SITE, 'public', '_blob'))}
    for deck in DECKS:
        d = os.path.join(SITE, 'slides', deck)
        for f in os.listdir(d):
            p = os.path.join(d, f)
            s = open(p, encoding='utf8').read()
            s2 = re.sub(r'%BASE%_blob/([0-9a-f]+)', lambda m: f'%BASE%_blob/{m.group(1)}.{exts.get(m.group(1), "png")}', s)
            if s2 != s: open(p, 'w', encoding='utf8').write(s2)

    for q in queries:
        for m in re.finditer(r'CREATE\s+TEMP(?:ORARY)?\s+TABLE\s+(\w+)\s+AS\s+[^;]*;', q.get('sql', ''), re.I | re.S):
            SETUP.setdefault(m.group(1), m.group(0))
    byslide = {}
    for q in queries: byslide.setdefault((q['deck'], q['slide']), []).append(q)
    orders = {d: json.load(open(os.path.join(SRC, d, 'deck.json')))['order'] for d in DECKS}
    for qz in QUIZZES:
        if qz['type'] != 'sql' or qz.get('answerSql'): continue
        here = byslide.get((qz['deck'], qz['slide']), [])
        h = open(os.path.join(SITE, 'slides', qz['deck'], qz['slide'] + '.html'), encoding='utf8').read()
        hsoup = BeautifulSoup(h, 'html.parser')
        def revealed_later(q):
            pre = hsoup.find('pre', attrs={'data-q': str(q['k'])})
            return pre is not None and (pre.has_attr('data-click') or any(p.has_attr('data-click') for p in pre.parents if hasattr(p, 'has_attr')))
        hidden = [q for q in here if revealed_later(q)]
        ok = lambda q: not q.get('norun') and not re.search(r'\[[a-z ]+\]|___', q.get('sql', ''))
        cand = []
        if re.search(r'Expected answer as shown', NOTES_BY.get((qz['deck'], qz['slide']), '')):
            cand = [q for q in hidden if ok(q)][-1:]
        if not cand:
            order = orders[qz['deck']]; i = order.index(qz['slide'])
            if i + 1 < len(order): cand = [q for q in byslide.get((qz['deck'], order[i + 1]), []) if ok(q)][:1]
        if cand and not cand[0].get('norun'):
            qz['answerFrom'] = f"{cand[0]['deck']}/{cand[0]['slide']}/{cand[0]['k']}"
            qz['answerSql'] = cand[0]['sql']
    json.dump(QUIZZES, open(os.path.join(SITE, 'data', 'quizzes.json'), 'w'), indent=1)
    # for the instructor's live page: every activity with its lecture, slide and title
    where = {}
    for num, deck, title, pages in lectures:
        for i, (sid, _, _) in enumerate(pages):
            where[f'{deck}/{sid}'] = (num, i + 1)
    dash = []
    for qz in QUIZZES:
        num, idx = where.get(qz['id'], (0, 0))
        h = BeautifulSoup(open(os.path.join(SITE, 'slides', qz['deck'], qz['slide'] + '.html'), encoding='utf8').read(), 'html.parser')
        t = h.find('h2'); pn = h.select_one('p.pn')
        dash.append({'id': qz['id'], 'lecture': num, 'slide': idx, 'page': pn.get_text().strip() if pn else '', 'title': t.get_text(' ', strip=True) if t else qz['slide'],
                     'type': qz['type'], 'label': qz.get('label', ''), 'options': qz.get('options'), 'fields': qz.get('fields'), 'checked': bool(qz.get('answerSql'))})
    dash.sort(key=lambda d: (d['lecture'], d['slide']))
    json.dump(dash, open(os.path.join(SITE, 'data', 'dashboard.json'), 'w'), indent=1)
    # Every run is rolled back, so a slide that uses a table made or changed on an earlier slide gets those
    # statements run first, hidden, in the same rolled-back run (its prelude).
    by = {}
    for q in queries: by.setdefault((q['deck'], q['slide']), []).append(q)
    for deck, chain in CHAINS:
        acc = []
        for sid in chain:
            qs = sorted(by.get((deck, sid), []), key=lambda q: q['k'])
            for q in qs:
                if acc: q['prelude'] = '\n'.join(acc)
            for q in qs:
                for st in q.get('sql', '').split(';'):
                    st = st.strip()
                    if re.match(r'(CREATE|INSERT|UPDATE|DELETE|ALTER)\b', st, re.I): acc.append(st + ';')
    json.dump(queries, open(os.path.join(SITE, 'data', 'queries.json'), 'w'), indent=1)
    open(os.path.join(SITE, 'data', 'setup.sql'), 'w').write('\n'.join(SETUP.values()) + '\n')

    # Slidev entries (lecture files of lectures that are not hosted are removed)
    for f in os.listdir(SITE):
        m = re.fullmatch(r'lec(\d\d)\.md', f)
        if m and int(m.group(1)) not in HOSTED: os.remove(os.path.join(SITE, f))
    for num, deck, title, pages in lectures:
        md = [f'''---
title: "DSC 100 · Lecture {num}: {title}"
info: Generated from the Claude Slides master deck. Do not edit here; edit the master and re-run the sync.
canvasWidth: 1440
aspectRatio: 4/3
routerMode: hash
transition: none
layout: deck
deck: {deck}
colorSchema: light
drawings:
  persist: false
download: false
selectable: true
clicks: {pages[0][1]}
---

<DeckSlide deck="{deck}" id="{pages[0][0]}" />
''']
        if NOTES and pages[0][2].strip():
            md.append('\n<!--\n' + pages[0][2].replace('-->', '—>').strip() + '\n-->\n')
        for sid, clicks, notes in pages[1:]:
            md.append(f'\n---\nlayout: deck\nclicks: {clicks}\n---\n\n<DeckSlide deck="{deck}" id="{sid}" />\n')
            if NOTES and notes.strip():
                md.append('\n<!--\n' + notes.replace('-->', '—>').strip() + '\n-->\n')
        open(os.path.join(SITE, f'lec{num:02d}.md'), 'w', encoding='utf8').write(''.join(md))

    nq = len(queries)
    print(json.dumps({'slides': sum(len(p) for *_, p in lectures), 'queries': nq,
                      'paired': sum(q['mode'] != 'none' for q in queries),
                      'table': sum(q['mode'] == 'table' for q in queries),
                      'psql': sum(q['mode'] == 'psql' for q in queries),
                      'images': len(blobs), 'missing_images': missing, 'activities': dict(__import__('collections').Counter(q['type'] for q in QUIZZES)), 'with_answer': sum(1 for q in QUIZZES if q.get('answerSql')),
                      'lectures': {f'lec{n:02d}': len(p) for n, _, _, p in lectures}}))


if __name__ == '__main__':
    main()
    # question slides and exit tickets: insert them into the lecture files, rebuild the dashboard list
    import questions
    questions.run()
