import {
  AccessoryId,
  AvatarId,
  CapeId,
  CatalogItem,
  HairId,
  MaskId,
  OutfitId,
  SavedLook,
  SceneId,
  StanceId,
  WardrobeState,
} from '../types/wardrobe';

export const AVATARS: CatalogItem<AvatarId>[] = [
  {
    id: 'rigged-skykid',
    name: '骨骼精雕光之子',
    subtitle: '混元3D四边面素体 · 绑骨换装 · WASD跑跳',
    tag: '可跑跳',
    swatch: ['#343b52', '#ffe49e'],
    glbUrl: '/models/sky_rigged_wardrobe.glb',
  },
  {
    id: 'sculpted-traveler',
    name: '红袍旅人光崽',
    subtitle: '混元3D一体精雕 · 经典红橙暖袍',
    tag: '精模',
    swatch: ['#d96941', '#f3ede5'],
    glbUrl: '/models/sky_traveler.glb',
  },
  {
    id: 'sky-kid',
    name: '经典光之子',
    subtitle: '温润剪影 · 全槽位自由换装',
    tag: '经典',
    swatch: ['#353a4d', '#ffe7a6'],
  },
  {
    id: 'spirit',
    name: '星灵先祖',
    subtitle: '半透星辉 · 灵体微光',
    tag: '限定',
    swatch: ['#59b8ff', '#d6f5ff'],
  },
  {
    id: 'frost',
    name: '雪灵旅人',
    subtitle: '瓷白肌理 · 冰蓝星瞳',
    tag: '纯净',
    swatch: ['#dce7f4', '#8fe8ff'],
  },
  {
    id: 'shadow',
    name: '暗影行者',
    subtitle: '黑曜微芒 · 琥珀流光',
    tag: '酷炫',
    swatch: ['#1e1a2b', '#ffab5e'],
  },
];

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

export const CAPES: CatalogItem<CapeId>[] = [
  {
    id: 'none',
    name: '无斗篷',
    subtitle: '展示完整素体与衣袍轮廓',
    tag: '纯净',
    swatch: ['#4d5266', '#2e3345'],
  },
  {
    id: 'classic',
    name: '旅人斗篷',
    subtitle: '经典垂坠剪裁与五星光翼纹',
    tag: '经典',
    swatch: ['#d97b4c', '#ffe49e'],
    defaultCapeColor: '#d97b4c',
    defaultTrimColor: '#ffe49e',
  },
  {
    id: 'white-gold',
    name: '白金华彩',
    subtitle: '纯白织锦与华丽金边滚纹',
    tag: '热门',
    swatch: ['#f5f1e8', '#ffd873'],
    defaultCapeColor: '#f5f1e8',
    defaultTrimColor: '#ffd873',
  },
  {
    id: 'butterfly',
    name: '蝶翼花瓣',
    subtitle: '分叉蝶翅造型，轻盈灵动',
    tag: '灵动',
    swatch: ['#f5b461', '#fff3c4'],
    defaultCapeColor: '#f5b461',
    defaultTrimColor: '#fff3c4',
  },
  {
    id: 'bat',
    name: '暗夜蝙蝠',
    subtitle: '尖锐锯齿下摆与立领设计',
    tag: '暗黑',
    swatch: ['#242033', '#b86bff'],
    defaultCapeColor: '#242033',
    defaultTrimColor: '#b86bff',
  },
  {
    id: 'sakura',
    name: '樱花流苏',
    subtitle: '层叠柔粉花瓣与暖白边饰',
    tag: '治愈',
    swatch: ['#f2a7bc', '#ffeaf2'],
    defaultCapeColor: '#f2a7bc',
    defaultTrimColor: '#ffeaf2',
  },
  {
    id: 'starlight',
    name: '星河薄纱',
    subtitle: '半透明深空织纱与点点星辰',
    tag: '梦幻',
    swatch: ['#2d4282', '#9be4ff'],
    defaultCapeColor: '#2d4282',
    defaultTrimColor: '#9be4ff',
  },
];

export const HAIRS: CatalogItem<HairId>[] = [
  { id: 'mushroom', name: '经典平菇', subtitle: '清爽饱满的少年蘑菇头', tag: '百搭', swatch: ['#f0ede7', '#d8d2c7'] },
  { id: 'white-bird', name: '白鸟双翼', subtitle: '向两侧飞扬的羽翼发簇', tag: '人气', swatch: ['#f7f5f0', '#e0d9cc'] },
  { id: 'dragon-bone', name: '龙骨高马尾', subtitle: '凌厉飘逸的高束长马尾', tag: '帅气', swatch: ['#eeeae4', '#cfc8bc'] },
  { id: 'twin-buns', name: '软萌双丸子', subtitle: '元气对称双髻与细碎刘海', tag: '可爱', swatch: ['#f3eee8', '#dfd4c7'] },
  { id: 'bamboo-hat', name: '隐士斗笠', subtitle: '古风竹编箬笠与飘逸丝带', tag: '古风', swatch: ['#d2b382', '#8f6b43'] },
  { id: 'long-flow', name: '精灵长发', subtitle: '温柔垂落肩后的柔顺长发', tag: '优雅', swatch: ['#f5f2ed', '#dad3c8'] },
  { id: 'fluffy-hood', name: '绒毛耳帽', subtitle: '毛绒尖耳暖帽与柔软绒球', tag: '软萌', swatch: ['#ebe5dc', '#c6b4a2'] },
];

export const MASKS: CatalogItem<MaskId>[] = [
  { id: 'classic-white', name: '初遇白面具', subtitle: '极简温润象牙白面具', tag: '经典', swatch: ['#f0ebe1', '#ffe8a8'] },
  { id: 'black-face', name: '黑脸面具', subtitle: '深邃黑曜基底与星辉双眸', tag: '热门', swatch: ['#1c1d26', '#fff2c2'] },
  { id: 'fox', name: '灵狐面具', subtitle: '朱红纹饰与尖耳狐面', tag: '国风', swatch: ['#f4efe6', '#d9534f'] },
  { id: 'chibi', name: '矮人圆面具', subtitle: '粉嫩腮红与圆润亮眼', tag: '萌系', swatch: ['#f2ebe2', '#f79fb0'] },
  { id: 'ancient-gold', name: '远古金纹', subtitle: '额间星菱与金色圣纹', tag: '圣洁', swatch: ['#e6dfd3', '#f5c75d'] },
  { id: 'butterfly', name: '蝶翼假面', subtitle: '轻盈蝶翼轮廓半面罩', tag: '优雅', swatch: ['#3c4166', '#9ce6ff'] },
];

export const OUTFITS: CatalogItem<OutfitId>[] = [
  { id: 'traveler', name: '旅人连体衣', subtitle: '简约修身剪裁与腰间束带', tag: '经典', swatch: ['#4a5166', '#d9c5a0'] },
  { id: 'knight-pants', name: '音韵武士裤', subtitle: '蓬松灯笼裤型与利落绑腿', tag: '神裤', swatch: ['#3a4459', '#e8d5b0'] },
  { id: 'overalls', name: '筑巢背带裤', subtitle: '少年感背带裤与温暖内搭', tag: '可爱', swatch: ['#5f768c', '#f0e6d8'] },
  { id: 'star-robe', name: '星辰长袍', subtitle: '垂坠礼服长摆与星芒金纹', tag: '华丽', swatch: ['#3b3659', '#f7d883'] },
  { id: 'winter-boots', name: '寒冬毛靴装', subtitle: '软糯毛领上衣与暖绒短靴', tag: '冬日', swatch: ['#7d5c58', '#f2ece4'] },
];

export const ACCESSORIES: CatalogItem<AccessoryId>[] = [
  { id: 'none', name: '无配饰', subtitle: '保留纯粹剪影之美', swatch: ['#4a4e5c', '#2c303d'] },
  { id: 'antlers', name: '圣光鹿角', subtitle: '晶莹微光的神鹿枝角', tag: '梦幻', swatch: ['#ffe8b8', '#fff7e0'] },
  { id: 'flower-crown', name: '浮光花环', subtitle: '轻柔花瓣与微光花蕾环饰', tag: '治愈', swatch: ['#f5a9c0', '#fff0b3'] },
  { id: 'scarf', name: '星尘围巾', subtitle: '温暖飘逸的颈间星光围巾', tag: '百搭', swatch: ['#e8c68b', '#fff0cc'] },
  { id: 'harp', name: '天籁竖琴', subtitle: '背负式鎏金月牙琴与光弦', tag: '乐器', swatch: ['#f0c869', '#fff4cc'] },
  { id: 'lantern-staff', name: '纸灯长杖', subtitle: '随身微晃的温暖发光提灯', tag: '氛围', swatch: ['#8a5e3c', '#ffcf70'] },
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
];

export const DYE_PALETTE = {
  capePrimary: [
    '#d97b4c', // 旅人暖橘
    '#f5f1e8', // 白金象牙
    '#242033', // 暗夜黑曜
    '#f2a7bc', // 樱花柔粉
    '#3d6fb8', // 晴空蔚蓝
    '#3d8f7e', // 雨林青碧
    '#8f4d63', // 暮色酒红
    '#6652a8', // 禁阁星紫
    '#e8b954', // 霞谷鎏金
  ],
  capeTrim: [
    '#ffe49e', // 晨光暖金
    '#ffffff', // 纯白星芒
    '#9be4ff', // 冰晶天蓝
    '#ffb8d1', // 樱雾浅粉
    '#c89eff', // 紫罗兰光
    '#88f5d6', // 荧光薄荷
    '#ff9b6a', // 晚霞余晖
  ],
  outfitPrimary: [
    '#4a5166', // 经典石板灰
    '#2e3242', // 深邃墨蓝
    '#e8e1d5', // 象牙米白
    '#6d586e', // 灰紫绒布
    '#4d695e', // 森野苍绿
    '#80564b', // 暖棕旅人
    '#3c5778', // 靛蓝织锦
  ],
  lightAccent: [
    '#ffe7a6', // 经典光之暖金
    '#9ae8ff', // 星灵冰蓝
    '#ffb8d6', // 樱粉微光
    '#9effd7', // 荧光翠绿
    '#d5b0ff', // 秘境星紫
    '#ffaa6e', // 落日余光
  ],
};

export const DEFAULT_STATE: WardrobeState = {
  avatar: 'rigged-skykid',
  height: 1.0,
  stance: 'relaxed',
  cape: 'white-gold',
  hair: 'white-bird',
  mask: 'classic-white',
  outfit: 'knight-pants',
  accessory: 'none',
  scene: 'home',
  dyes: {
    capePrimary: '#f5f1e8',
    capeTrim: '#ffd873',
    outfitPrimary: '#3e475c',
    lightAccent: '#ffe7a6',
  },
};

export const BUILTIN_PRESETS: SavedLook[] = [
  {
    id: 'builtin-rigged-whitebird',
    name: '骨骼精雕 · 白鸟武士',
    subtitle: '全套混元3D精模（白鸟+白金斗篷+武士裤）可跑跳',
    builtin: true,
    createdAt: 0,
    state: {
      avatar: 'rigged-skykid',
      height: 1.0,
      stance: 'relaxed',
      cape: 'white-gold',
      hair: 'white-bird',
      mask: 'classic-white',
      outfit: 'knight-pants',
      accessory: 'none',
      scene: 'home',
      dyes: {
        capePrimary: '#f5f1e8',
        capeTrim: '#ffd873',
        outfitPrimary: '#3e475c',
        lightAccent: '#ffe7a6',
      },
    },
  },
  {
    id: 'builtin-rigged-prairie',
    name: '云野跑跳 · 鹿角武士',
    subtitle: '骨骼精雕 + 音韵武士裤 + 圣光鹿角 + 竖琴',
    builtin: true,
    createdAt: 1,
    state: {
      avatar: 'rigged-skykid',
      height: 0.96,
      stance: 'sassy',
      cape: 'none',
      hair: 'white-bird',
      mask: 'classic-white',
      outfit: 'knight-pants',
      accessory: 'harp',
      scene: 'prairie',
      dyes: {
        capePrimary: '#f5f1e8',
        capeTrim: '#ffd873',
        outfitPrimary: '#3e475c',
        lightAccent: '#ffe8a8',
      },
    },
  },
  {
    id: 'builtin-dragon-veteran',
    name: '盐系龙骨大佬',
    subtitle: '龙骨 + 黑脸 + 暗夜蝙蝠 + 1号高个',
    builtin: true,
    createdAt: 1,
    state: {
      avatar: 'shadow',
      height: 1.22,
      stance: 'confident',
      cape: 'bat',
      hair: 'dragon-bone',
      mask: 'black-face',
      outfit: 'knight-pants',
      accessory: 'scarf',
      scene: 'valley',
      dyes: {
        capePrimary: '#242033',
        capeTrim: '#ffbe73',
        outfitPrimary: '#2d3140',
        lightAccent: '#ffcf85',
      },
    },
  },
  {
    id: 'builtin-sakura-chibi',
    name: '软萌樱花矮人',
    subtitle: '双丸子 + 矮人面具 + 樱花斗篷 + 花环',
    builtin: true,
    createdAt: 2,
    state: {
      avatar: 'sky-kid',
      height: 0.72,
      stance: 'sassy',
      cape: 'sakura',
      hair: 'twin-buns',
      mask: 'chibi',
      outfit: 'overalls',
      accessory: 'flower-crown',
      scene: 'prairie',
      dyes: {
        capePrimary: '#f2a7bc',
        capeTrim: '#fff0f5',
        outfitPrimary: '#6b7e96',
        lightAccent: '#ffd4e5',
      },
    },
  },
  {
    id: 'builtin-vault-spirit',
    name: '禁阁星灵先祖',
    subtitle: '星灵体 + 隐士斗笠 + 星河斗篷 + 提灯',
    builtin: true,
    createdAt: 3,
    state: {
      avatar: 'spirit',
      height: 1.12,
      stance: 'scholar',
      cape: 'starlight',
      hair: 'bamboo-hat',
      mask: 'ancient-gold',
      outfit: 'star-robe',
      accessory: 'lantern-staff',
      scene: 'vault',
      dyes: {
        capePrimary: '#2b407d',
        capeTrim: '#9be4ff',
        outfitPrimary: '#363b66',
        lightAccent: '#9ae8ff',
      },
    },
  },
  {
    id: 'builtin-forest-fox',
    name: '雨林灵狐旅人',
    subtitle: '白鸟 + 灵狐面具 + 蝶翼斗篷 + 竖琴',
    builtin: true,
    createdAt: 4,
    state: {
      avatar: 'frost',
      height: 0.96,
      stance: 'pray',
      cape: 'butterfly',
      hair: 'white-bird',
      mask: 'fox',
      outfit: 'winter-boots',
      accessory: 'harp',
      scene: 'forest',
      dyes: {
        capePrimary: '#3f8f83',
        capeTrim: '#a8ffe8',
        outfitPrimary: '#384c59',
        lightAccent: '#8ff7df',
      },
    },
  },
];
