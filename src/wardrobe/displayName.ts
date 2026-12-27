import { chineseNames, type NameKind } from '../data/outfitNames.zh';
import type { Item } from './LocalWardrobe';

const seasons = [
  '', '', '感恩季', '追光季', '归属季', '音韵季', '魔法季', '圣岛季', '预言季',
  '梦想季', '集结季', '小王子季', '风行季', '潜海季', '表演季', '破晓季',
  '欧若拉季', '追忆季', '夜行季', '拾光季', '归巢季', '九色鹿季', '筑巢季',
  '二重奏季', '姆明季', '彩染季', '青鸟季', '双星季·暮星篇', '迁徙季', '织光季',
  '狂欢季', '致梵高季',
];
const events: Record<string,string> = {
  fortune:'春节', bloom:'花憩节', nature:'海洋节', rainbow:'缤纷飞行日', color:'缤纷飞行日',
  anniv:'周年庆', feast:'宴会节', treasure:'寻宝节', sunlight:'夏之日', summer:'夏之日',
  moonlight:'月光节', style:'时装节', mischief:'恶作剧之日', music:'音乐节', love:'同心节',
  sanrio:'大耳狗联动', furniture:'家具',
};
const kinds: Record<NameKind,string> = {
  notice:'公告用名', common:'图鉴或常用名', description:'描述名，游戏内名称待核对', unknown:'暂无中文名',
};

function origin(season = '') {
  const [key, n] = season.split('_');
  if (key === 'season') return seasons[Number(n)] || '';
  if (!events[key]) return '';
  return /^\d{2}$/.test(n) ? '20'+n+'年'+events[key] : events[key];
}

export const normalizeSearch = (text: string) => text.normalize('NFKC').toLowerCase().trim();

export function displayName(item: Pick<Item,'name'|'label'|'season'>) {
  const key = item.name.replace(/^CharSkyKid_/, '');
  const value = Object.hasOwn(chineseNames,key) ? chineseNames[key] : undefined;
  const { title, aliases, kind } = value ?? { title:item.label, aliases:[], kind:'unknown' as const };
  const source = origin(item.season);
  const tooltip = [title, source, kinds[kind], aliases.length ? '也可搜索 '+aliases.join('、') : '', item.name]
    .filter(Boolean).join('\n');
  const search = normalizeSearch([title, ...aliases, source, item.label, item.name].join(' '));
  return { title, kind, source, tooltip, search };
}