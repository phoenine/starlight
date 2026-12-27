import {
  CatalogItem,
  EmoteCatalogItem,
  GaitId,
  SceneId,
  StanceId,
} from '../types/wardrobe';

export const HEIGHT_PRESETS: { label: string; value: number; desc: string }[] = [
  { label: '矮人', value: 0.72, desc: '超萌小矮人' },
  { label: '萌娃', value: 0.86, desc: '娇小灵动' },
  { label: '标准', value: 1.0, desc: '经典身高' },
  { label: '高挑', value: 1.13, desc: '修长优雅' },
  { label: '1号高个', value: 1.24, desc: '气场全开' },
];

export const STANCES: CatalogItem<StanceId>[] = [
  { id: 'relaxed', name: '经典自然', subtitle: '轻盈放松的旅人站姿' },
  { id: 'confident', name: '警惕抱胸', subtitle: '高冷酷帅的经典站姿' },
  { id: 'sassy', name: '俏皮叉腰', subtitle: '自信灵动的活泼姿态' },
  { id: 'scholar', name: '学者背手', subtitle: '沉稳内敛的优雅站姿' },
  { id: 'pray', name: '祈愿星光', subtitle: '轻捧心火的治愈姿态' },
];

export const DEFAULT_GAIT: GaitId = 'walk-brisk';

export const GAIT_CATEGORIES = ['日常行走', '跑步冲刺', '特殊步态', '侧移后退'] as const;

export const GAITS: {
  id: GaitId;
  category: typeof GAIT_CATEGORIES[number];
  name: string;
  subtitle: string;
  clipName?: string;
  groundStart?: number;
  facingOffset?: number;
  speed: number;
  timeScale: number;
}[] = [
  { id: 'walk-brisk', category: '日常行走', name: '轻快漫步', subtitle: '默认步态，步伐轻盈', clipName: 'WalkBrisk', speed: 1.55, timeScale: 1.05 },
  { id: 'walk', category: '日常行走', name: '散步', subtitle: '自然轻松的旅人步态', clipName: 'Walk', speed: 1.24, timeScale: 1.25 },
  { id: 'walk-weary', category: '特殊步态', name: '疲惫缓步', subtitle: '失意疲倦的慢步', clipName: 'WalkWeary', speed: 0.94, timeScale: 1.0 },
  { id: 'walk-native', category: '日常行走', name: '原生行走', subtitle: '保留动画包原本的手臂和斗篷姿势', groundStart: 1160, speed: 1.42, timeScale: 1 },
  { id: 'walk-arms', category: '日常行走', name: '抬臂迈步', subtitle: '微抬双臂向前迈步', groundStart: 1180, speed: 1.38, timeScale: 1 },
  { id: 'stagger', category: '特殊步态', name: '蹒跚前行', subtitle: '步幅不均的蹒跚步伐', groundStart: 920, speed: 1.04, timeScale: 0.72 },
  { id: 'stoop', category: '特殊步态', name: '弯腰前行', subtitle: '压低身体向前走', groundStart: 980, speed: 1.2, timeScale: 0.8 },
  { id: 'jog', category: '跑步冲刺', name: '小步快跑', subtitle: '小步幅快节奏跑动', groundStart: 66, speed: 1.8, timeScale: 1.05 },
  { id: 'jog-open', category: '跑步冲刺', name: '展臂小跑', subtitle: '张开双臂轻松小跑', groundStart: 260, speed: 2.55, timeScale: 1 },
  { id: 'run', category: '跑步冲刺', name: '奔跑', subtitle: '舒展流畅的小跑姿态', clipName: 'Run', groundStart: 240, speed: 4.1, timeScale: 1.12 },
  { id: 'sprint', category: '跑步冲刺', name: '疾跑冲刺', subtitle: '全速向前冲刺', clipName: 'Sprint', groundStart: 26, speed: 5.35, timeScale: 1.05 },
  { id: 'dash', category: '跑步冲刺', name: '俯身冲刺', subtitle: '身体前倾，大步冲刺', groundStart: 680, speed: 5.35, timeScale: 0.84 },
  { id: 'strafe-left', category: '侧移后退', name: '向左侧移', subtitle: '左肩朝向移动方向', groundStart: 300, facingOffset: -Math.PI / 2, speed: 1.85, timeScale: 1 },
  { id: 'strafe-right', category: '侧移后退', name: '向右侧移', subtitle: '右肩朝向移动方向', groundStart: 320, facingOffset: Math.PI / 2, speed: 1.85, timeScale: 1 },
  { id: 'jog-back', category: '侧移后退', name: '后退小跑', subtitle: '背向移动方向小跑', groundStart: 340, facingOffset: Math.PI, speed: 1.7, timeScale: 0.93 },
];

export const EMOTES: EmoteCatalogItem[] = [
  // 光遇社交动作 (KayKit 重定向)
  { id: 'sit-floor', name: '席地而坐', subtitle: '安静盘坐于地面休息', clipName: 'SitFloor', category: 'social', loop: true, source: 'KayKit', swatch: ['#6882b8', '#ffe4a3'] },
  { id: 'lie-down', name: '躺地小憩', subtitle: '惬意侧躺看星星', clipName: 'LieDown', category: 'social', loop: true, source: 'KayKit', swatch: ['#5578a6', '#d8e9ff'] },
  { id: 'cast-light', name: '高举心火', subtitle: '向上举起希望之光', clipName: 'CastLight', category: 'social', loop: false, source: 'KayKit', swatch: ['#f5b95b', '#fff5cc'] },
  { id: 'interact', name: '先祖交互', subtitle: '伸手触碰光之回忆', clipName: 'Interact', category: 'social', loop: false, source: 'KayKit', swatch: ['#7ec8e3', '#fff0b3'] },
  { id: 'pick-up', name: '拾取烛火', subtitle: '俯身轻拾地面微光', clipName: 'PickUp', category: 'social', loop: false, source: 'KayKit', swatch: ['#e89c5e', '#ffe49e'] },
  { id: 'startled', name: '受惊吓跳', subtitle: '被吓到后仰一跳', clipName: 'Startled', category: 'social', loop: false, source: 'KayKit', swatch: ['#c7697a', '#ffd4dc'] },
  { id: 'faint', name: '摔倒装死', subtitle: '向后仰倒保持躺平', clipName: 'Faint', category: 'social', loop: false, clampHold: true, source: 'KayKit', swatch: ['#5a5f78', '#b8c4e0'] },

  // 情绪与姿态 (Moveset Free)
  { id: 'heart-hands', name: '双手比心', subtitle: '在头顶比出暖心爱意', clipName: 'HeartHands', category: 'emote', loop: true, source: 'Moveset', swatch: ['#f28aa8', '#ffe6ef'] },
  { id: 'peace-sign', name: '比耶拍照', subtitle: '元气举手摆出剪刀手', clipName: 'PeaceSign', category: 'emote', loop: true, source: 'Moveset', swatch: ['#f7c663', '#fff4cc'] },
  { id: 'cheer', name: '欢呼喝彩', subtitle: '握拳挥舞开心庆祝', clipName: 'Cheer', category: 'emote', loop: true, source: 'Moveset', swatch: ['#ff9d66', '#ffe4a3'] },
  { id: 'flex', name: '展示力量', subtitle: '经典加油猛男动作', clipName: 'Flex', category: 'emote', loop: true, source: 'Moveset', swatch: ['#72a6d4', '#e0f0ff'] },
  { id: 'dab', name: '搞怪摆姿', subtitle: '酷炫趣味定格动作', clipName: 'Dab', category: 'emote', loop: true, source: 'Moveset', swatch: ['#8f73d9', '#e5d4ff'] },
  { id: 'crouch', name: '蹲下躲藏', subtitle: '悄悄蹲低身形躲猫猫', clipName: 'Crouch', category: 'emote', loop: true, source: 'Moveset', swatch: ['#5d7873', '#c9f2e6'] },
  { id: 'crawl', name: '爬行前行', subtitle: '贴地匍匐捉迷藏', clipName: 'Crawl', category: 'emote', loop: true, source: 'Moveset', swatch: ['#6f6680', '#ddd4eb'] },
  { id: 'fall', name: '失重坠落', subtitle: '空中手脚挥舞下落感', clipName: 'Fall', category: 'emote', loop: true, source: 'Moveset', swatch: ['#4871a8', '#bae4ff'] },

  // 舞蹈动作 (Moveset Free)
  { id: 'dance-sway', name: '轻柔摇摆', subtitle: '随风轻晃的治愈舞步', clipName: 'DanceSway', category: 'dance', loop: true, source: 'Moveset', swatch: ['#f2a7bc', '#fff0f5'] },
  { id: 'dance-slow', name: '舒缓慢舞', subtitle: '优雅舒缓的星光慢舞', clipName: 'DanceSlow', category: 'dance', loop: true, source: 'Moveset', swatch: ['#7982c9', '#dfe2ff'] },
  { id: 'dance-clap', name: '拍手欢舞', subtitle: '举手打节拍快乐蹦跳', clipName: 'DanceClap', category: 'dance', loop: true, source: 'Moveset', swatch: ['#f5b461', '#fff3c4'] },
  { id: 'dance-disco', name: '迪斯科舞', subtitle: '复古指针律动派对', clipName: 'DanceDisco', category: 'dance', loop: true, source: 'Moveset', swatch: ['#a36be0', '#f0c4ff'] },
  { id: 'dance-bounce', name: '律动蹦跳', subtitle: '充满活力的节奏晃动', clipName: 'DanceBounce', category: 'dance', loop: true, source: 'Moveset', swatch: ['#52b59b', '#c4ffed'] },
  { id: 'dance-twist', name: '扭扭舞', subtitle: '俏皮复古扭腰摇摆', clipName: 'DanceTwist', category: 'dance', loop: true, source: 'Moveset', swatch: ['#e87b64', '#ffd8cc'] },
];

export const SCENES: CatalogItem<SceneId>[] = [
  {
    id: 'home',
    name: '遇境 · 暮色星海',
    subtitle: '月牙浅滩、镜面水波与晚霞星空',
    tag: '大厅',
    swatch: ['#2d3566', '#f2a47e'],
  },
  {
    id: 'prairie',
    name: '云野 · 浮光晴空',
    subtitle: '碧绿草坡、翻涌云海与漫天光蝶',
    tag: '治愈',
    swatch: ['#7ec8e3', '#95d68a'],
  },
  {
    id: 'forest',
    name: '雨林 · 荧光秘境',
    subtitle: '古树细雨、荧光水母与幽蓝秘雾',
    tag: '幽谧',
    swatch: ['#163547', '#67f0d2'],
  },
  {
    id: 'valley',
    name: '霞谷 · 落日冰原',
    subtitle: '瑰丽残阳、镜面冰湖与雪峰剪影',
    tag: '壮丽',
    swatch: ['#f07855', '#ffd07a'],
  },
  {
    id: 'vault',
    name: '禁阁 · 星河穹顶',
    subtitle: '悬浮石台、金色星轨与浮空烛火',
    tag: '神秘',
    swatch: ['#171a42', '#ffd87a'],
  },
  {
    id: 'nest',
    name: '筑巢 · 暖光小屋',
    subtitle: '云端石木居所，自由摆放家具与灯光',
    tag: '可布置',
    swatch: ['#4b3c5e', '#ffd494'],
  },
];
