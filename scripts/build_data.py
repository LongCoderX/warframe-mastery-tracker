import hashlib, os, sys, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, OUT = os.path.join(ROOT, 'data', 'raw'), os.path.join(ROOT, 'data.js'); CACHE = os.path.join(ROOT, '.cache')
WFCD = 'https://raw.githubusercontent.com/WFCD/warframe-items/master/data/json/'
ITEM_FILES = ['Warframes.json', 'Primary.json', 'Secondary.json', 'Melee.json', 'SentinelWeapons.json',
              'Sentinels.json', 'Pets.json', 'Misc.json', 'Archwing.json', 'Arch-Gun.json', 'Arch-Melee.json']
AUX_FILES = {'zh.json': WFCD + 'i18n/zh.json', 'Relics.json': WFCD + 'Relics.json', 'Mods.json': WFCD + 'Mods.json'}
UA = {'User-Agent': 'warframe-mastery-tracker/0.1 (personal project)'}
GROUPS = [('warframe', '战甲'), ('primary', '主武器'), ('secondary', '副武器'), ('melee', '近战武器'),
          ('companion', '守护 / 同伴'), ('sentinelWeapon', '守护武器'), ('archwing', '空战战甲'),
          ('archgun', '空战枪械'), ('archmelee', '空战近战'), ('modular', '模块化部件'), ('amp', '指挥官增幅器')]
AMP_NO = {'Raplak Prism': 1, 'Shwaak Prism': 2, 'Granmu Prism': 3, 'Rahn Prism': 4, 'Cantic Prism': 5, 'Lega Prism': 6, 'Klamora Prism': 7,
          'Pencha Scaffold': 1, 'Shraksun Scaffold': 2, 'Klebrik Scaffold': 3, 'Phahd Scaffold': 4, 'Exard Scaffold': 5, 'Dissic Scaffold': 6, 'Propa Scaffold': 7,
          'Clapkra Brace': 1, 'Juttni Brace': 2, 'Lohrin Brace': 3, 'Anspatha Brace': 4, 'Suo Brace': 5, 'Plaga Brace': 6, 'Certus Brace': 7}
DMG_ZH = {'Impact': '冲击', 'Puncture': '穿刺', 'Slash': '切割', 'Heat': '火焰', 'Cold': '冰冻', 'Electricity': '电击', 'Toxin': '毒素', 'Blast': '爆炸', 'Radiation': '辐射', 'Magnetic': '磁力', 'Viral': '病毒', 'Corrosive': '腐蚀', 'Gas': '毒气', 'Void': '虚空'}
CLASS_ZH = {'Assault Saw': '突击锯', 'Bayonet': '刺刀', 'Blade And Whip': '剑鞭', 'Claws': '双爪', 'Daggers': '匕首', 'Dual Daggers': '双匕首', 'Dual Nikanas': '双侍刃', 'Dual Swords': '双剑', 'Fists': '拳套', 'Glaives': '战刃', 'Gunblade': '枪刃', 'Hammers': '锤', 'Heavy Blade': '巨刃', 'Heavy Scythe': '重型镰刀', 'Machetes': '砍刀', 'Nikanas': '侍刃', 'Nunchaku': '双截棍', 'Polearms': '长柄武器', 'Rapiers': '细剑', 'Scythes': '镰刀', 'Sparring': '搏击', 'Staves': '长棍', 'Sword And Shield': '剑盾', 'Swords': '剑', 'Tonfas': '拐刃', 'Two-Handed Nikana': '双手侍刃', 'Warfans': '武扇', 'Whips': '鞭'}
CAT_CLASS = {'Assault Saw': 'Assault Saw', 'Bayonet': 'Bayonet', 'Blade and Whip': 'Blade And Whip', 'Claws': 'Claws', 'Dagger': 'Daggers', 'Dual Daggers': 'Dual Daggers', 'Dual Nikanas': 'Dual Nikanas', 'Dual Swords': 'Dual Swords', 'Fist': 'Fists', 'Glaive': 'Glaives', 'Gunblade': 'Gunblade', 'Hammer': 'Hammers', 'Heavy Blade': 'Heavy Blade', 'Heavy Scythe': 'Heavy Scythe', 'Machete': 'Machetes', 'Nikana': 'Nikanas', 'Nunchaku': 'Nunchaku', 'Polearm': 'Polearms', 'Rapier': 'Rapiers', 'Scythe': 'Scythes', 'Sparring': 'Sparring', 'Staff': 'Staves', 'Sword and Shield': 'Sword And Shield', 'Sword': 'Swords', 'Tonfa': 'Tonfas', 'Two-Handed Nikana': 'Two-Handed Nikana', 'Warfan': 'Warfans', 'Whip': 'Whips'}
SENTINEL_WEAPON_OWNER = {'Artax': ['Taxon'], 'Multron': ['Oxylus'], 'Deconstructor': ['Helios', 'Helios Prime'], 'Deconstructor Prime': ['Helios Prime'], 'Sweeper': ['Carrier'], 'Sweeper Prime': ['Carrier Prime'], 'Deth Machine Rifle': ['Dethcube'], 'Deth Machine Rifle Prime': ['Dethcube Prime'], 'Laser Rifle': ['Wyrm'], 'Prime Laser Rifle': ['Wyrm Prime'], 'Burst Laser': ['Shade'], 'Burst Laser Prime': ['Shade Prime'], 'Prisma Burst Laser': ['Prisma Shade'], 'Stinger': ['Djinn'], 'Vulklok': ['Diriga'], 'Verglas': ['Nautilus'], 'Verglas Prime': ['Nautilus Prime']}
TYPE_ZH = {'Warframe': '战甲', 'Necramech': '殁世机甲', 'Rifle': '步枪', 'Shotgun': '霰弹枪', 'Bow': '弓', 'Sniper': '狙击枪', 'Launcher': '发射器', 'Pistol': '手枪', 'Dual Pistols': '双持手枪', 'Throwing': '投掷武器', 'Melee': '近战', 'Zaw Component': 'Zaw 部件', 'Kitgun Component': '组合枪部件', 'K-Drive Component': '悬浮板部件', 'Amp': '增幅器棱镜', 'Sentinel': '守护', 'Pets': '同伴', 'Companion Weapon': '守护武器'}
SKIP_RAW = {'Relics.json', 'zh.json', 'drops_all.json', 'Components.json', 'wiki_acq.json', 'Mods.json', 'melee_stances.json', 'melee_categories.json'}
GROUPS_FILES = {'Warframes.json': 'warframe', 'Primary.json': 'primary', 'Secondary.json': 'secondary', 'Melee.json': 'melee',
                'SentinelWeapons.json': 'sentinelWeapon', 'Sentinels.json': 'sentinel', 'Pets.json': 'pet', 'Misc.json': 'modular'}
CAMP_GROUPS = [('Moa', '机械同伴 · 恐鸟', '恐鸟'), ('Hound', '机械同伴 · 猎犬', '猎犬'), ('Vulpaphyla', '动物同伴 · 猫', '狐帕菲拉'),
               ('Kavat', '动物同伴 · 猫', '库娃'), ('Predasite', '动物同伴 · 狗', '扑猎达赛'), ('Charger', '动物同伴 · 狗', '疾冲者'), ('Kubrow', '动物同伴 · 狗', '库狛')]
SRC_RULES = [('氏族研究', r'\bdojo\b|Tenno Lab|\bresearch(ed)?\b|Clan Dojo'), ('赏金', r'\bBount(y|ies)\b'), ('任务', r'\bquest\b'), ('午夜电波', 'Nightwave'), ('入侵', r'\bInvasion\b'), ('Baro', 'Baro Ki|Void Trader'), ('突击', r'\bSortie\b'), ('集团', r'\bSyndicate\b|Standing'), ('王境', 'Circuit|Duviri'), ('遗物', r'\bRelic\b|Void Fissure|Prime Resurgence'), ('商城', r'\bMarket\b|\.market')]
SRC_ORDER = ['商城', '氏族研究', '任务', '赏金', '遗物', '王境', '集团', 'Baro', '午夜电波', '入侵', '突击']; _R = {}
def load_raw(name):
 if name not in _R:
  with open(os.path.join(RAW, name), encoding='utf-8') as f: _R[name] = json.load(f)
 return _R[name]
def build_en2zh(zh):
 out = {}
 for fname in sorted(os.listdir(RAW)):
  if not fname.endswith('.json') or fname in SKIP_RAW: continue
  try: data = load_raw(fname)
  except Exception: continue
  if not isinstance(data, list): continue
  for it in data:
   if isinstance(it, dict) and (en := it.get('name')):
    if z := (zh.get(it.get('uniqueName')) or {}).get('name'): out[en] = z
 return out
def zhof_map(en2zh): return lambda en: en2zh.get(en, en)
def build_modular_final(mod_raw, en2zh, zaw_type_zh):
 if not mod_raw: return None
 zhof, k, z, a = zhof_map(en2zh), mod_raw.get('kitgun') or {}, mod_raw.get('zaw') or {}, mod_raw.get('amp') or {}
 gi, li = z.get('gripInfo') or {}, z.get('linkInfo') or {}
 kg = {'chambers': [{'en': c, 'zh': zhof(c), 'desc': modular_wiki.KITGUN_CHAMBER_DESC.get(c, '')} for c in k.get('chambers', [])]}
 for f in ('gripsPrimary', 'gripsSecondary', 'loaders'): kg[f] = [{'en': x, 'zh': zhof(x)} for x in k.get(f, [])]
 kg['tables'] = {c: {r: {'dtypes': [[d, DMG_ZH.get(d, d)] for d in t['dtypes']], 'rateLabel': t['rateLabel'], 'rows': t['rows']}
                     for r, t in roles.items()} for c, roles in (k.get('tables') or {}).items()}
 zw = {'strikes': [{'en': s, 'zh': zhof(s)} for s in z.get('strikes', [])],
       'grips': [{'en': g, 'zh': zhof(g), 'kind': gi.get(g, {}).get('kind', ''), 'dmgBonus': gi.get(g, {}).get('dmgBonus', 0),
                  'baseSpeed': gi.get(g, {}).get('baseSpeed', 0)} for g in z.get('grips', [])],
       'links': [{'en': l, 'zh': zhof(l), **li.get(l, {})} for l in z.get('links', [])],
       'types': dict(z.get('types') or {}), 'combos': z.get('combos', {})}
 for key, val in list(zw['types'].items()):
  zw['types'][key] = modular_wiki.ZAW_TYPE_ZH.get(val, CLASS_ZH.get(CAT_CLASS.get(val, val), val))
 amp = {'prisms': [{'n': p['n'], 'en': p['en'], 'zh': zhof(p['en']), 'desc': p.get('desc', ''), 'stats': p.get('stats')} for p in a.get('prisms', [])],
        'scaffolds': [{'n': p['n'], 'en': p['en'], 'zh': zhof(p['en']), 'desc': p.get('desc', ''), 'stats': p.get('stats')} for p in a.get('scaffolds', [])],
        'braces': [{'n': b['n'], 'en': b['en'], 'zh': zhof(b['en']), 'energy': b['energy'], 'delay': b['delay'], 'rate': b['rate'], 'crit': b['crit'], 'status': b['status'], 'effect': b.get('effect', '')} for b in a.get('braces', [])]}
 return {'kitgun': kg, 'zaw': zw, 'amp': amp}
def download(url, dest):
 import urllib.request
 tmp = dest + '.part'; req = urllib.request.Request(url, headers=UA)
 with urllib.request.urlopen(req, timeout=120) as r, open(tmp, 'wb') as f:
  while (chunk := r.read(1 << 16)): f.write(chunk)
 os.replace(tmp, dest)
def ensure_raw(offline):
 os.makedirs(RAW, exist_ok=True)
 for name in list(ITEM_FILES) + list(AUX_FILES):
  dest = os.path.join(RAW, name)
  if os.path.exists(dest) and os.path.getsize(dest) > 0: continue
  if offline: raise SystemExit(f'缺少缓存文件 {name}，且指定了 --offline')
  print(f'下载 {name} ...'); download(AUX_FILES.get(name, WFCD + urllib.parse.quote(name)), dest)
def classify_group(fname, items):
 if fname in GROUPS_FILES: return GROUPS_FILES[fname]
 names = {it.get('uniqueName', '') for it in items}
 if any('Odonata' in n for n in names) or 'Odonata' in ' '.join(it.get('name', '') for it in items): return 'archwing'
 if any(n in ' '.join(names) for n in ('ArchSwordWeapon', 'ArchSwordHook', 'GrnArchHand', 'ArchAxeWeapon')): return 'archmelee'
 return 'archgun'
def load_items():
 items = {}
 for fname in sorted(os.listdir(RAW)):
  if not fname.endswith('.json') or fname in SKIP_RAW: continue
  try: data = load_raw(fname)
  except Exception: continue
  if not isinstance(data, list) or not data or not isinstance(data[0], dict): continue
  if 'masterable' not in data[0] and 'uniqueName' not in data[0]: continue
  group = classify_group(fname, data)
  for it in data:
   uid = it.get('uniqueName')
   if not uid or uid in items: continue
   if not (it.get('masterable') or (it.get('type') == 'Amp' and (it.get('name') or '').endswith('Prism'))): continue
   it = dict(it); it['_group'] = group
   items[uid] = it
 for it in items.values():
  if it.get('type') == 'Companion Weapon': it['_group'] = 'sentinelWeapon'
  elif it.get('type') == 'Zaw Component': it['_group'] = 'modular'
 return items
def mastery_points(it):
 t, g, name = it.get('type', ''), it.get('_group', ''), it.get('name') or ''
 if t == 'Necramech': return 8000
 if name == 'Paracesis' or name.startswith(('Kuva ', 'Tenet ', 'Coda ')): return 4000
 if g in ('warframe', 'archwing') or t in ('Sentinel', 'Pets') or t == 'K-Drive Component': return 6000
 return 3000
def build_deps(items):
 for uid, it in items.items():
  counts = {}
  for c in it.get('components') or []:
   cu, n = c.get('uniqueName'), int(c.get('itemCount') or 1)
   if cu and cu != uid and cu in items: counts[cu] = counts.get(cu, 0) + n
  it['_deps'] = sorted(counts.items(), key=lambda kv: items[kv[0]]['name'])
 used_by = {}
 for uid, it in items.items():
  for duid, n in it['_deps']: used_by.setdefault(duid, []).append((uid, n))
 for uid, it in items.items(): it['_used_by'] = used_by.get(uid, [])
def clean_relic_name(name):
 n = re.sub(r'\s+(Intact|Exceptional|Flawless|Radiant)$', '', (name or '').strip())
 if m := re.match(r'^(Lith|Meso|Neo|Axi|Requiem)\s+(.+)$', n): return m.group(1), m.group(2)
 return None, n
def build_relics(items):
 path = os.path.join(RAW, 'Relics.json')
 if not os.path.exists(path): return
 text = open(path, encoding='utf-8').read(); part2relics, seen = {}, set()
 for seg in text.split('},{"uniqueName":"')[1:]:
  m = re.search(r'"name":"([^"]+)"', seg)
  if not m or not m.group(1).endswith('Intact'): continue
  tier, num = clean_relic_name(m.group(1))
  if not tier or (tier, num) in seen: continue
  seen.add((tier, num)); v = bool(re.search(r'"vaulted":true', seg))
  for iu in re.findall(r'"item":\{"name":"(?:[^"\\]|\\.)*","uniqueName":"([^"]+)"', seg):
   part2relics.setdefault(iu, set()).add((tier, num, v))
 for uid, it in items.items():
  rel = set()
  for c in it.get('components') or []:
   if (cu := c.get('uniqueName')) in part2relics: rel |= part2relics[cu]
  if rel: it['_relics'] = sorted(rel, key=lambda x: (x[0], relic_sort_num(x[1]), x[2]))
  elif it.get('isPrime'): it['_relics'] = []
def relic_sort_num(num):
 if m := re.match(r'([A-Za-z]*)(\d+)(.*)', num or ''): return m.group(1), int(m.group(2)), m.group(3)
 return num or '', 0, ''
ACQ_CACHE = os.path.join(RAW, 'wiki_acq.json')
def wiki_title(it):
 if m := re.search(r'/w/([^?#]+)', it.get('wikiaUrl') or ''):
  return urllib.parse.unquote(m.group(1)).replace('_', ' ').replace('%2F', '/')
 return it.get('name') or ''
def clean_acq(text):
 if not text: return ''
 text = re.sub(r'\s+', ' ', re.sub(r'&#160;|&nbsp;', ' ', re.sub(r'\[\s*edit\s*\|\s*edit\s*\]', ' ', html.unescape(text)))).strip()
 if (i := text.find("All drop rates data is obtained from DE's official drop tables")) >= 0: text = text[:i].strip()
 for marker in ['Manufacturing Requirements', 'Historical', 'History', 'Patch History', 'Trivia', 'Gallery', 'Media', 'Bugs', 'Known Bugs', 'Notes', 'References', 'See Also', 'See also', 'Drop Locations', 'Drop Table', 'Videos']:
  if (i := text.find(marker)) > 40: text = text[:i].strip()
 text = re.sub(r'(This weapon|It) can be sold for [^.]*\.\s*', '', text)
 text = re.sub(r'\s+', ' ', re.sub(r'\s+([.,;:!?])', r'\1', text)).strip(' .;,')
 if len(text) > 420:
  cut = text[:420]; j = max(cut.rfind('. '), cut.rfind('; '))
  text = cut[:j + 1] if j > 120 else cut.rsplit(' ', 1)[0] + '…'
 return text
def static_acq(it):
 en = it.get('name') or ''
 if it.get('type') == 'Amp':
  return "在 Cetus 的 The Quills 或 Fortuna 的 Vox Solaris 处用声望购买增幅器棱镜蓝图，再与支架、连接器组装成增幅器；升到 30 级后需在对应商人处镀金再升一次才计入精通。Mote Prism 为 The Quills 预制的入门增幅器（完成 Saya's Vigil 后获得）。"
 if it.get('_group') in ('companion', 'pet', 'sentinel'):
  if 'Moa' in en: return '在 Fortuna 的 Legs 处用声望购买恐鸟部件（型号 Model、核心 Core、陀螺 Gyro、支架 Bracket）并组装；升到 30 级后在 Legs 处镀金再升一次才计入精通。不同型号决定自带技能。'
  if 'Hound' in en:
   return '在 Deimos 的 Necralisk 找 Father 用声望购买猎犬部件（型号 Model、核心 Core、支架 Bracket、稳定器 Stabilizer）并组装；升到 30 级后在 Father 处镀金再升一次才计入精通。不同型号决定自带技能。'
 return ''
def wiki_text(title, cache=True):
 import urllib.request
 q = urllib.parse.urlencode({'action': 'parse' if cache else 'query', 'page': title, 'prop': 'text', 'format': 'json', 'redirects': '1'})
 req = urllib.request.Request('https://wiki.warframe.com/api.php?' + q, headers=UA)
 with urllib.request.urlopen(req, timeout=40) as r: return json.load(r)
def fetch_acq(title):
 d = wiki_text(title)
 if 'error' in d or 'parse' not in d: return None
 for p in re.split(r'<h2[^>]*>', d['parse']['text']['*'])[1:]:
  if 'Acquisition' in re.sub(r'<[^>]+>', '', p.split('</h2>')[0]).strip():
   body = re.split('<h2', re.sub(r'<(style|script|table)[^>]*>.*?</\1>', ' ', p.split('</h2>', 1)[1], flags=re.S))[0]
   return clean_acq(re.sub(r'<[^>]+>', ' ', body))
 return None
def fallback_title(it):
 en, t = it.get('name') or '', it.get('type') or ''
 if t == 'Amp': return 'Mote Amp' if en == 'Mote Prism' else 'Amp'
 if it.get('_group') == 'companion':
  if 'Moa' in en: return 'MOA (Companion)'
  if 'Hound' in en: return 'Hound (Companion)'
 return None
def _load_cache(path, empty):
 if os.path.exists(path):
  try:
   with open(path, encoding='utf-8') as f: return json.load(f)
  except Exception: pass
 return empty
def _pool_map(work, todo, workers):
 import concurrent.futures
 with concurrent.futures.ThreadPoolExecutor(workers) as ex: return list(ex.map(work, todo))
def scrape_acq(items, refresh=False, offline=False):
 cache = _load_cache(ACQ_CACHE, {})
 todo = [uid for uid, it in items.items() if not it.get('isPrime') and (refresh or uid not in cache)]
 if not todo: return cache
 if offline:
  print(f'[offline] 跳过抓取 {len(todo)} 个 Wiki 条目')
  return cache
 print(f'抓取 Wiki 获取方式：{len(todo)} 个条目 ...'); t0, done = time.time(), 0
 def work(uid):
  for attempt in range(3):
   try: return uid, fetch_acq(wiki_title(items[uid]))
   except Exception: time.sleep(1.2 * (attempt + 1))
  return uid, False
 for uid, txt in _pool_map(work, todo, 6):
  if txt is False: continue
  cache[uid], done = txt or '', done + 1
  if done % 25 == 0:
   json.dump(cache, open(ACQ_CACHE, 'w', encoding='utf-8'), ensure_ascii=False)
   print(f'  {done}/{len(todo)}  ({time.time() - t0:.0f}s)')
 retry = [uid for uid, it in items.items() if not it.get('isPrime') and uid in cache and not cache[uid] and fallback_title(it)]
 if retry:
  print(f'回退抓取 {len(retry)} 个通用页面条目 ...')
  def work2(uid):
   for attempt in range(3):
    try: return uid, fetch_acq(fallback_title(items[uid])) or ''
    except Exception: time.sleep(1.2 * (attempt + 1))
   return uid, None
  for uid, txt in _pool_map(work2, retry, 4):
   if txt: cache[uid] = txt
 json.dump(cache, open(ACQ_CACHE, 'w', encoding='utf-8'), ensure_ascii=False); print(f'Wiki 抓取完成，用时 {time.time() - t0:.0f}s')
 missing = sum(1 for uid, it in items.items() if not it.get('isPrime') and not cache.get(uid))
 print(f'  仍无获取方式文本的非 Prime 条目: {missing}')
 return cache
def huiji_url(it, zh_name):
 if it.get('_group') != 'warframe': return ''
 en = it.get('name') or ''; title = zh_name if zh_name and zh_name != en else en
 if title == en:
  if m := re.match(r'^(.+) Prime$', en): title = m.group(1) + '/Prime'
  elif m := re.match(r'^(.+) Umbra$', en): title = m.group(1) + '/Umbra'
 return 'https://warframe.huijiwiki.com/wiki/' + urllib.parse.quote(title, safe='/')
def derive_src(acq_text):
 if not acq_text: return []
 out = [name for name, pat in SRC_RULES if re.search(pat, acq_text)]
 return sorted(dict.fromkeys(out), key=lambda x: SRC_ORDER.index(x) if x in SRC_ORDER else 99)
STANCE_CACHE = os.path.join(RAW, 'melee_stances.json')
STANCE_RE = None
def fetch_stance_text(title):
 d = wiki_text(title)
 if 'error' in d or 'parse' not in d: return None
 t = re.sub(r'<style.*?</style>|<script.*?</script>', ' ', d['parse']['text']['*'], flags=re.S)
 t = re.sub(r'<img[^>]*alt="([^"]*)"[^>]*>', r' \1 ', t)
 return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', t)))
def parse_stances(text):
 if not (m := STANCE_RE.search(text or '')): return None
 raw = re.sub(r'\s+stance(s)?\s*$', '', m.group(1).strip(), flags=re.I).replace(' and ', ', '); pve, conclave = [], []
 for p in [x.strip() for x in raw.split(',') if x.strip()]:
  c = 'conclave' in p.lower()
  name = re.sub(r'^the\s+', '', re.sub(r'\s+minor$', '', re.sub(r'\s*\([^)]*\)\s*', '', p).strip(' ,')), flags=re.I)
  if name: (conclave if c else pve).append(name)
 return {'pve': pve, 'conclave': conclave}
def scrape_stances(items, refresh=False, offline=False):
 cache = _load_cache(STANCE_CACHE, {})
 todo = [uid for uid, it in items.items() if it.get('_group') == 'melee' and (refresh or uid not in cache)]
 if not todo: return cache
 if offline:
  print(f'[offline] 跳过抓取 {len(todo)} 个近战架势条目')
  return cache
 print(f'抓取近战架势信息：{len(todo)} 个条目 ...'); t0, done = time.time(), 0
 def work(uid):
  for attempt in range(3):
   try: return uid, parse_stances(fetch_stance_text(wiki_title(items[uid])))
   except Exception: time.sleep(1.2 * (attempt + 1))
  return uid, False
 for uid, res in _pool_map(work, todo, 6):
  if res is False: continue
  cache[uid], done = res or {'pve': [], 'conclave': []}, done + 1
  if done % 25 == 0:
   json.dump(cache, open(STANCE_CACHE, 'w', encoding='utf-8'), ensure_ascii=False)
   print(f'  {done}/{len(todo)}  ({time.time() - t0:.0f}s)')
 json.dump(cache, open(STANCE_CACHE, 'w', encoding='utf-8'), ensure_ascii=False); print(f'架势抓取完成，用时 {time.time() - t0:.0f}s')
 return cache
CAT_CACHE = os.path.join(RAW, 'melee_categories.json')
def scrape_categories(items, offline=False):
 try: cache = _load_cache(CAT_CACHE, {'cats': {}}).get('cats', {})
 except Exception: cache = {}
 todo = [wiki_title(it) for uid, it in items.items() if it.get('_group') == 'melee' and wiki_title(it) not in cache]
 if not todo or offline: return cache
 print(f'抓取近战分类信息：{len(todo)} 个条目 ...')
 def fetch(batch):
  import urllib.request
  q = urllib.parse.urlencode({'action': 'query', 'prop': 'categories', 'titles': '|'.join(batch), 'cllimit': 'max', 'format': 'json', 'redirects': '1'})
  req = urllib.request.Request('https://wiki.warframe.com/api.php?' + q, headers=UA); dd = None
  for attempt in range(3):
   try:
    with urllib.request.urlopen(req, timeout=40) as r: dd = json.load(r)
    break
   except Exception: time.sleep(1.5 * (attempt + 1))
  if not dd: return {}
  return {p['title']: [c['title'].replace('Category:', '') for c in p.get('categories', [])] for p in dd['query']['pages'].values()}
 for res in _pool_map(fetch, [todo[i:i + 15] for i in range(0, len(todo), 15)], 4): cache.update(res)
 json.dump({'titles': todo, 'cats': cache}, open(CAT_CACHE, 'w', encoding='utf-8'), ensure_ascii=False)
 return cache
def _stance_mods(zh):
 info, pvp = {}, {}; path = os.path.join(RAW, 'Mods.json')
 if not os.path.exists(path): return info, pvp, {}
 for seg in open(path, encoding='utf-8').read().split('},{"uniqueName":"')[1:]:
  if '"type":"Stance Mod"' not in seg: continue
  uid = seg.split('"', 1)[0]; m, c = re.search(r'"name":"([^"]+)"', seg), re.search(r'"compatName":"([^"]*)"', seg)
  if m:
   name = m.group(1); info[name] = (c.group(1) if c else '', (zh.get(uid) or {}).get('name') or name)
   pvp[name] = '/PvPMods/' in uid
 return info, pvp, {k.lower(): k for k in info}
def _base_record(uid, it, zh, stances, cats, stance_info, stance_pvp, pve_seen, name_by_en, canon, norm_stance):
 z, en = zh.get(uid) or {}, it.get('name') or ''; name = z.get('name') or en
 desc = re.sub(r'^（英文：[^）]*）\s*', '', html.unescape(re.sub(r'<[^>]*>', '', z.get('description') or it.get('description') or '').strip()))
 if len(desc) > 220: desc = desc[:220].rstrip() + '…'
 g, type_zh, sub, cls_en, pve_en, con_en = it['_group'], TYPE_ZH.get(it.get('type') or '', it.get('type') or ''), None, '', [], []
 if g == 'sentinel': g, sub, type_zh = 'companion', '守护 · 哨兵', '守护'
 elif g == 'pet':
  cg = next(((a, b) for key, a, b in CAMP_GROUPS if key in en), (None, None))
  g, sub, type_zh = 'companion', cg[0] or '动物同伴 · 狗', cg[1] or '同伴'
 elif g in ('primary', 'secondary'): sub = type_zh
 elif g == 'melee':
  stc = stances.get(uid) or {}
  for key, is_con in (('pve', False), ('conclave', True)):
   for nm in stc.get(key) or []:
    c, isc = norm_stance(nm)
    if is_con or isc: con_en.append(c)
    else: pve_en.append(c)
  for nm in pve_en + con_en:
   if nm in stance_info and stance_info[nm][0]:
    cls_en = stance_info[nm][0]
    break
  if not cls_en:
   for cat in cats.get(wiki_title(it), []):
    if cat in CAT_CLASS:
     cls_en = CAT_CLASS[cat]
     break
  sub = CLASS_ZH.get(cls_en, cls_en or '其他')
 elif g == 'modular':
  t0 = it.get('type') or ''
  if t0 == 'Amp': g, sub, type_zh = 'amp', '棱镜', '棱镜'
  else: sub = {'Kitgun Component': '组合枪', 'Zaw Component': '组合刀', 'K-Drive Component': '滑板'}.get(t0, '其他')
 rec = {'id': uid, 'name': name, 'en': en, 'group': g, 'type': type_zh, 'mr': int(it.get('masteryReq') or 0), 'img': it.get('imageName') or '', 'tradable': bool(it.get('tradable')), 'points': mastery_points(it), 'desc': desc, 'wiki': it.get('wikiaUrl') or ''}
 if sub: rec['sub'] = sub
 if g == 'amp': rec['ampNo'] = AMP_NO.get(en, 0)
 if g == 'sentinelWeapon':
  if owners := SENTINEL_WEAPON_OWNER.get(en): rec['owner'] = ' / '.join(name_by_en.get(o, o) for o in owners)
  elif '/MoaPets/' in uid: rec['owner'] = '恐鸟（MOA）'
  elif '/ZanukaPets/' in uid: rec['owner'] = '猎犬（Hound）'
 if g == 'melee':
  if not pve_en and not con_en and cls_en:
   for nm, (cl, _z) in stance_info.items():
    if cl == cls_en: (con_en if stance_pvp.get(nm) and nm not in pve_seen else pve_en).append(nm)
  pve_zh = [stance_info[n][1] if n in stance_info else n for n in pve_en]
  con_zh = [stance_info[n][1] if n in stance_info else n for n in con_en]
  if pve_zh: rec['stances'] = pve_zh
  if con_zh: rec['cStances'] = con_zh
 if wz := huiji_url(it, name): rec['wikiZh'] = wz
 if it.get('isPrime'):
  rec['prime'], rec['vaulted'] = True, bool(it.get('vaulted'))
  if it.get('_relics'): rec['relics'] = [[t, n, 1 if v else 0] for t, n, v in it['_relics']]
 for field, flag in (('marketCost', 'market'), ('bpCost', 'bp')):
  if it.get(field) is not None: rec[flag] = it[field]
 if it.get('buildPrice') is not None and (it.get('components') or it.get('_deps')): rec['build'] = it['buildPrice']
 if it['_deps']: rec['deps'] = [[d, n] for d, n in it['_deps']]
 return rec
def cache_path():
 h = hashlib.sha256()
 for fn in sorted(os.listdir(RAW)) + ['build_data.py', 'quests_data.py', 'modular_wiki.py']:
  p = os.path.join(RAW, fn) if fn.endswith('.json') else os.path.join(ROOT, 'scripts', fn)
  st = os.stat(p); h.update(f'{fn}:{st.st_mtime_ns}:{st.st_size};'.encode())
 return os.path.join(CACHE, 'build_data_' + h.hexdigest() + '.js')
def main():
 global html, json, re, marshal, urllib, modular_wiki, STANCE_RE; refresh_wiki, offline = '--refresh-wiki' in sys.argv, '--offline' in sys.argv
 ensure_raw(offline)
 if offline and not refresh_wiki and os.path.exists(p := cache_path()):
  try:
   b = open(p, 'rb').read()
   if b.startswith(b'window.WF_DATA='):
    with open(OUT, 'wb') as f: f.write(b.replace(b'__GEN__', time.strftime('%Y-%m-%d %H:%M').encode()))
    n = b.count(b'"tradable":'); print(f'写出 {OUT}：{n} 件物品，{os.path.getsize(OUT) / 1024:.0f} KB')
    return
  except Exception: pass
 import html, json, re, marshal, urllib.parse, modular_wiki, quests_data
 STANCE_RE = re.compile(r'Stance[^.]{0,120}?(?:matches|matching)\s+([^.]+)', re.I)
 zh = load_raw('zh.json'); items = load_items()
 build_deps(items); build_relics(items)
 acq = scrape_acq(items, refresh=refresh_wiki, offline=offline)
 stances = scrape_stances(items, refresh=refresh_wiki, offline=offline); cats = scrape_categories(items, offline=offline)
 modular = build_modular_final(modular_wiki.build_modular_wiki(offline=offline, refresh=refresh_wiki), build_en2zh(zh), {})
 stance_info, stance_pvp, lower_stance = _stance_mods(zh); pve_seen = set()
 for stc in stances.values(): pve_seen.update(stc.get('pve') or [])
 def canon(nm): return nm if nm in stance_info else lower_stance.get(re.sub(r'^the\s+', '', nm, flags=re.I).strip().lower(), nm)
 def norm_stance(nm):
  s0 = re.sub(r'^conclave[- ]exclusive\s+', '', re.sub(r'^the\s+', '', nm, flags=re.I), flags=re.I)
  return canon(s0), 'conclave' in nm.lower()
 name_by_en = {(it.get('name') or ''): ((zh.get(uid) or {}).get('name') or it.get('name') or '') for uid, it in items.items()}
 out = []
 for uid, it in items.items():
  rec = _base_record(uid, it, zh, stances, cats, stance_info, stance_pvp, pve_seen, name_by_en, canon, norm_stance)
  a = clean_acq(acq.get(uid) or '') or static_acq(it)
  if a: rec['acq'] = a
  if not it.get('isPrime'):
   src = derive_src(a) or (['商城'] if it.get('marketCost') is not None or it.get('bpCost') is not None else [])
   en = it.get('name') or ''
   for pfx, tag in (('Kuva ', '玄骸武器'), ('Tenet ', '姐妹武器'), ('Coda ', 'Coda武器')):
    if en.startswith(pfx): src = [tag] + src
   if src: rec['src'] = src[:3]
  out.append(rec)
 out.sort(key=lambda r: ([g[0] for g in GROUPS].index(r['group']), r['mr'], r.get('ampNo') or 99 if r['group'] == 'amp' else 0, r['name'].lower()))
 amp_parts = {'prism': [], 'scaffold': [], 'brace': []}
 if os.path.exists(os.path.join(RAW, 'Misc.json')):
  for x in load_raw('Misc.json'):
   if x.get('type') != 'Amp': continue
   en = x.get('name') or ''
   k = 'prism' if en.endswith('Prism') else 'scaffold' if en.endswith('Scaffold') else 'brace' if en.endswith('Brace') else None
   if k: amp_parts[k].append({'n': AMP_NO.get(en, 0), 'en': en, 'zh': (zh.get(x.get('uniqueName')) or {}).get('name') or en})
 for k in amp_parts: amp_parts[k].sort(key=lambda p: (p['n'] == 0, p['n']))
 item_id_by_en = {r['en'].lower(): r['id'] for r in out if r.get('en')}; quests_out = []
 for q in quests_data.QUESTS:
  qrec = dict(q)
  if rids := [item_id_by_en[en.lower()] for en in qrec.pop('rewardItems', []) if en.lower() in item_id_by_en]: qrec['rewardIds'] = rids
  quests_out.append(qrec)
 data = {'generatedAt': time.strftime('%Y-%m-%d %H:%M'), 'groups': [{'k': k, 'n': n} for k, n in GROUPS], 'ampParts': amp_parts, 'modular': modular, 'questArcs': quests_data.QUEST_ARCS, 'quests': quests_out, 'items': out}
 cp = cache_path(); gen = data['generatedAt']
 data['generatedAt'] = '__GEN__'
 js = ('window.WF_DATA=' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n').encode()
 if offline and not refresh_wiki:
  try:
   os.makedirs(CACHE, exist_ok=True); tmp = cp + '.part'
   open(tmp, 'wb').write(js); os.replace(tmp, cp)
  except Exception: pass
 with open(OUT, 'wb') as f: f.write(js.replace(b'__GEN__', gen.encode()))
 with_acq, with_deps, with_relics = sum(1 for r in out if r.get('acq')), sum(1 for r in out if r.get('deps')), sum(1 for r in out if r.get('relics'))
 print(f'写出 {OUT}：{len(out)} 件物品，{os.path.getsize(OUT) / 1024:.0f} KB')
 print(f'  带获取方式摘要: {with_acq}；带配方依赖: {with_deps}；带遗物信息: {with_relics}')
 print('  分组统计:', {g[1]: sum(1 for r in out if r['group'] == g[0]) for g in GROUPS})
if __name__ == '__main__': main()
