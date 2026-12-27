const VERSION_BRIEF = {
  edition: '暖阳中继站 · 版本速报',
  version: '版本 45 · Tau',
  updatedAt: '2026-12',
  summary: '以 Tau 主线更新、每周科研奖励与交易市场为核心，整理当前值得优先体验的内容。',
  highlights: [
    { title: 'Tau 主线继续推进', detail: '优先完成前置主线与节点解锁，再进入 Tau 相关任务链。', tag: '主线' },
    { title: '每周科研与执刑官', detail: '深层科研、时光科研与执刑官源力石仍是稳定的周常收益。', tag: '周常' },
    { title: 'Prime 与奸商轮换', detail: '先查杜卡德/白金临界汇率，再决定币买或白金购买。', tag: '市场' },
  ],
};

const POPULAR_BUILDS = [
  {
    id: 'revenant',
    frame: 'Revenant Prime',
    role: '坦度 / 控场',
    mods: ['Mesmer Skin 强化', '盲怒', '瞬时坚毅', '简化', '延伸', '适应'],
    arcanes: ['赋能·优雅', '赋能·充沛'],
    playstyle: '用催眠皮肤抵消伤害，以亡者幽影覆盖战场，适合高难生存与仲裁。',
  },
  {
    id: 'wisp',
    frame: 'Wisp Prime',
    role: '辅助 / 持续输出',
    mods: ['技能强度', '技能持续时间', '川流不息 Prime', '有备而来', '延伸'],
    arcanes: ['赋能·充沛', '赋能·迅速'],
    playstyle: '用储能微粒提供生命、移速与攻速，兼顾团队续航和裂隙输出。',
  },
  {
    id: 'saryn',
    frame: 'Saryn Prime',
    role: '范围清图',
    mods: ['盲怒', '瞬时坚毅', '延伸', '简化', '强度 / 持续平衡'],
    arcanes: ['赋能·充沛', '赋能·加速'],
    playstyle: '孢子扩散配合毒雾，适合圣殿、防御和普通星图清图。',
  },
  {
    id: 'mesa',
    frame: 'Mesa Prime',
    role: '枪械爆发',
    mods: ['心智偏狭', '瞬时坚毅', '盲怒', '简化', '川流不息 Prime'],
    arcanes: ['赋能·迅速', '赋能·加速'],
    playstyle: '和平使者负责大范围自动瞄准，注意保持技能效率与生存位。',
  },
];

const BEGINNER_ROADMAP = [
  { stage: '1 · 启程', goal: '完成觉醒与沃尔的战利品', tasks: ['熟悉移动与传识', '解锁铸造厂', '制作第一套完整装备'] },
  { stage: '2 · 开图', goal: '打通地球至木星主线节点', tasks: ['完成接合点', '加入氏族', '建立稳定的 MOD 与内融核心来源'] },
  { stage: '3 · 体系', goal: '完成内战并解锁核心系统', tasks: ['解锁突击与裂罅', '开始专精与执刑官', '配置第一套钢铁之路武器'] },
  { stage: '4 · 钢铁之路', goal: '完成星图并进入钢铁之路', tasks: ['收集 8 个钢铁精华', '兑换钢铁之路 MOD', '准备生存、清图与单体三套配置'] },
  { stage: '5 · 终局', goal: '稳定处理每周与高难内容', tasks: ['执刑官 / 科研', '无尽回廊', '仲裁与深层裂缝'] },
];

const QUICK_TIPS = [
  { category: '紫卡', title: '先看武器倾向', detail: '低倾向武器更看重功能词条；高倾向武器再追求多重、暴击与元素组合。' },
  { category: '紫卡', title: '锁定核心属性', detail: '先确定武器流派，再判断暴击、触发、射速与负词条是否真正有效。' },
  { category: '遗物', title: '按需选择裂隙等级', detail: '金部件与稀有奖励通常值得无瑕；普通铜部件可优先控制时间成本。' },
  { category: '遗物', title: '组队轮换提高效率', detail: '同等级遗物四人轮选能增加高稀有度奖励的获取机会。' },
  { category: '交易', title: '先算临界汇率', detail: '临界汇率 = 杜卡德 ÷ 白金。当前汇率更高时，币买更省。' },
];

export class NewsGuideService {
  getVersionBrief() {
    return structuredCloneSafe(VERSION_BRIEF);
  }

  getPopularBuilds() {
    return structuredCloneSafe(POPULAR_BUILDS);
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
