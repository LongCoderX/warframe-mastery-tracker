const VERSION_BRIEF = {
  edition: '暖阳中继站 · SolRelay',
  version: '官方公告',
  updatedAt: '2026-12',
  summary: '聚合 Warframe 官方公告、四界实时时钟、全平原赏金监控、军械库精通与虚空市集行情。',
  highlights: [
    { title: 'Prime 重生新年活动即将上线', url: 'https://www.warframe.com/en/news/prime-resurgence-new-years-event-2027', date: '2026-12-22', tag: 'Prime' },
    { title: '在线收听《Warframe：Tau》官方原声带', url: 'https://www.warframe.com/news/warframe-tau-official-soundtrack', date: '2026-12-15', tag: '官方影音' },
    { title: '在《Warframe：Tau》中觉醒于一个新的星系', url: 'https://www.warframe.com/tau', date: '2026-12-09', tag: '官方公告' },
  ],
};

const POPULAR_BUILDS = [
  {
    id: 'revenant',
    frame: 'Revenant Prime',
    role: '无敌生存 / 高难通用',
    mods: ['催眠护盾', '盲怒', '瞬时坚毅', '持久力 Prime', '川流不息 Prime', '简化'],
    arcanes: ['蜕化·升腾', '赋能·充沛'],
    playstyle: '核心堆技能强度拉高「催眠皮肤」免伤层数，配集团卡「催眠护盾」为全队兜底，仲裁、执刑官与钢铁之路最稳生存位。',
  },
  {
    id: 'wisp',
    frame: 'Wisp Prime',
    role: '全能辅助 / 移速攻速',
    mods: ['暗影 聚精会神', '盲怒', '持久力 Prime', '川流不息 Prime', '适应', '融合储能池'],
    arcanes: ['蜕化·升腾', '蜕化·效能'],
    playstyle: '三色储能池提供生命上限、回复、射速攻速与控场电击，兼顾团队生存、跑图效率与裂隙速刷。',
  },
  {
    id: 'saryn',
    frame: 'Saryn Prime',
    role: '大范围清图 / 武器增伤',
    mods: ['延伸', '过度延展', '暗影 聚精会神', '持久力 Prime', '川流不息 Prime', '翻滚防护'],
    arcanes: ['蜕化·升腾', '赋能·充沛'],
    playstyle: '以「毒性孢子」配合「剧毒鞭笞」持续扩散腐蚀伤害，精英圣殿突袭与防御清图标杆。',
  },
  {
    id: 'mesa',
    frame: 'Mesa Prime',
    role: '自动锁敌爆发',
    mods: ['心志偏狭', '弹指瞬技', '瞬时坚毅', '持久力 Prime', '川流不息 Prime', '适应'],
    arcanes: ['赋能·迅速', '赋能·充沛'],
    playstyle: '2 技能「靶场」+ 3 技能「破碎护盾」提供 95% 弹道减伤，4 技能「和平使者」极速倾泻火力清理全场。',
  },
];

const BEGINNER_GUIDE = {
  principle: '主线剧情 + 星球接合点绝对优先：先把普通星图一路推到塞德娜与虚空，不要在前 20 小时死磕夜灵平野或奥布山谷声望。',
  mustUnlockEarly: [
    {
      title: '① 第一时间加入满研究氏族道场',
      when: '开局 MR 0–2 立刻做',
      detail: '建造氏族钥匙进入道场，直接用现金复制 Wukong、Nezha、伊格尼斯·亡魂、各类武器蓝图与龙钥（开火卫二遗迹腐化 MOD 必备）。',
    },
    {
      title: '② 主线优先推进《第二场梦》→《内战》',
      when: '打通天王星 / 塞德娜接合点',
      detail: '这两条主线是 Warframe 真正的分水岭：解锁指挥官、专精学派、每日突击与裂罅（紫卡）系统，并白送强力近战「破碎的战争之剑」。',
    },
    {
      title: '③ 提前筹备《新纪之战》双硬前置',
      when: '进入冥王星前就顺手准备',
      detail: '开启《新纪之战》必须先完成《澎湃狂潮》（造出「航道星舰」）并完成《惊惧之心》（造出「虚空锐将」殁世机甲，材料可在火卫二殁世幽都刷取或交易部件）。提前准备可避免主线卡关！',
    },
    {
      title: '④ 支线《僵局协议》与主线《新纪之战》白送神器',
      when: 'MR 4 起 / 通关新纪之战',
      detail: '《僵局协议》直接送「驱魔之刃」（全星图通杀回旋刃）；《新纪之战》送「太始弓」（无限弹药高暴击，可直接打钢铁之路）。',
    },
  ],
  starterFrames: [
    {
      name: 'Wukong',
      en: 'Wukong',
      mr: 0,
      role: '首选全能生存甲',
      source: '氏族道场「Tenno 实验室」直接复制蓝图',
      reason: '1 技能「天圣双身」自动帮打、2 技能「筋斗游云」高速飞行无视激光并回血、3 技能「三头六臂」高护甲 + 3 次被动免死，公认萌新开图最强保姆甲。',
    },
    {
      name: 'Rhino',
      en: 'Rhino',
      mr: 0,
      role: '零门槛护盾坦克',
      source: '金星「Fossa」刺杀 Boss 豺狼掉落部件',
      reason: '2 技能「钢化皮肤」提供独立无敌护盾与完全免控，3 技能「战吼」稳定增伤，不吃稀有 MOD 也能平推整个普通星图。',
    },
    {
      name: 'Nezha',
      en: 'Nezha',
      mr: 0,
      role: '高机动免控生存',
      source: '氏族道场「Tenno 实验室」直接复制蓝图',
      reason: '3 技能「混天火绫」提供 90% 减伤并免疫异常与击倒，2 技能「乾坤火圈」产血蓝球续航极强，手感轻快。',
    },
  ],
  starterWeapons: [
    {
      name: '海克',
      en: 'Hek',
      mr: 4,
      slot: '主武器 · 霰弹枪',
      source: '轨道飞行器商店 25,000 现金买蓝图',
      reason: '前期单发伤害最扎实的霰弹枪，装上基础伤害与多重射击（进阶配钢铁防线「散射正义」），轻松秒杀全部星球接合点魅影。',
    },
    {
      name: '驱魔之刃',
      en: 'Xoris',
      mr: 4,
      slot: '近战 · 回旋刃',
      source: '金星支线《僵局协议》通关直接赠送',
      reason: '蓄力投掷后按重击空中引爆，超大范围必触电击异常，一套基础暴击/重击卡即可清穿整个普通星图。',
    },
    {
      name: '伊格尼斯·亡魂',
      en: 'Ignis Wraith',
      mr: 9,
      slot: '主武器 · 火焰喷射器',
      source: '氏族道场「化学实验室」直接复制蓝图',
      reason: '大范围穿透火焰扫图，不用精准瞄准、推图开箱效率极高，MR 9 必做的主力清图武器。',
    },
    {
      name: '太始弓',
      en: 'Nataruk',
      mr: 0,
      slot: '主武器 · 弓箭（进阶）',
      source: '主线《新纪之战》通关直接赠送（自带催化剂）',
      reason: '完美蓄力具备极高暴击、无限弹药与无限穿透，拿到后可直接胜任仲裁、执刑官与钢铁之路开荒。',
    },
  ],
};

const BEGINNER_ROADMAP = [
  { stage: '1 · 启程开图', goal: '地球 → 金星 → 水星 → 火星（主线优先）', tasks: ['完成《觉醒》《沃尔的战利品》，立刻加入满研氏族', '刷金星「豺狼」做 Rhino 或道场直接拿 Wukong', '升到 MR 4 造「海克」，做支线《僵局协议》拿「驱魔之刃」'] },
  { stage: '2 · 接合点平推', goal: '火卫一 / 谷神星 → 木星 → 土星 → 天王星', tasks: ['沿接合点任务直推主线，火卫二刷遗迹攒基础腐化 MOD（盲怒/瞬时坚毅/弹指瞬技/心志偏狭）', '同步开启《第二场梦》与《内战》，解锁指挥官与突击', '升到 MR 9 在道场复制「伊格尼斯·亡魂」提升清图效率'] },
  { stage: '3 · 新纪筹备', goal: '提前完成《澎湃狂潮》与《惊惧之心》', tasks: ['建造「航道星舰」并顺手造出「虚空锐将」殁世机甲', '打通冥王星与塞德娜接合点，完成《牺牲》拿 Excalibur Umbra', '推进《新纪之战》领取主力神器「太始弓」'] },
  { stage: '4 · 扎里曼与仲裁', goal: '清空全部普通星图节点，解锁仲裁与钢铁之路', tasks: ['完成《扎里曼的天使》获取「奏凯」等灵化武器与「蜕化」系列赋能', '打仲裁换取全套「镀层」MOD（如「镀层 分裂膛室」）与「翻滚防护」「适应」', '开启钢铁之路，用 Teshin 每周轮换与无尽回廊获取灵化之源'] },
  { stage: '5 · 终局周常', goal: '稳定收割高价值周常与终局配装', tasks: ['每周清执刑官猎杀、解剖圣所衰退室 ×5、深层科研 / 时光科研', '地球·钢铁守望向 Palladino 换未开裂罅，无尽回廊拿核心灵化武器（如灵化托里德）', '结合虚空市集比价与全平原赏金监控按需补齐收藏'] },
];

const QUICK_TIPS = [
  { category: 'MOD 基石', title: '优先升满核心基础卡与镀层卡', detail: '膛线/黄蜂螫刺/压迫点先升到 8 级即可省大量内融核心；进仲裁后第一时间换齐「镀层 分裂膛室」「适应」「翻滚防护」。' },
  { category: '阿耶精华', title: '高效率刷阿耶精华靠平原赏金', detail: '希图斯/奥布山谷/魔胎之境高阶赏金均掉落「阿耶精华」（用于瓦奇娅兑换出库 Prime 遗物），可在「平原赏金」页添加监控。' },
  { category: '遗物', title: '金部件一定四人光辉轮换', detail: '用虚空光体将遗物精炼至「光辉」后，在招募频道组 4 人同遗物车队，稀有金部件掉率从 10% 跃升至约 34.4%。' },
  { category: '交易', title: '国际服优先以 Warframe Market 为准', detail: '买卖 Prime 部件、P 卡与赋能先查 WFM 中文站实时在线最低卖单；巴罗在港时高于临界汇率选杜卡德币买更划算。' },
];

export class NewsGuideService {
  getVersionBrief() {
    return structuredCloneSafe(VERSION_BRIEF);
  }

  getPopularBuilds() {
    return structuredCloneSafe(POPULAR_BUILDS);
  }

  getBeginnerGuide() {
    return structuredCloneSafe(BEGINNER_GUIDE);
  }

  getBeginnerRoadmap() {
    return structuredCloneSafe(BEGINNER_ROADMAP);
  }

  getQuickTips(category = 'all') {
    const tips = category === 'all'
      ? QUICK_TIPS
      : QUICK_TIPS.filter((tip) => tip.category === category);
    return structuredCloneSafe(tips);
  }

  getAll() {
    return {
      version: this.getVersionBrief(),
      builds: this.getPopularBuilds(),
      beginnerGuide: this.getBeginnerGuide(),
      roadmap: this.getBeginnerRoadmap(),
      tips: this.getQuickTips(),
    };
  }
}

function structuredCloneSafe(value) {
  return typeof structuredClone === 'function'
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));
}
