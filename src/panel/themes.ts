/**
 * 菜单随猫变色：每只猫一套「琉璃」主题。
 * glow 是光晕与高光（亮色，用在深色模式和氛围光上），deep 是浅色背景上读得清的同色深调（开关、滑块、强调文字）。
 */
export interface PanelTheme {
  /** 主题名，显示在换猫列表里 */
  name: string;
  glow: string;
  deep: string;
  /** 光晕的第二种色调，让顶部氛围光不是单色 */
  halo: string;
}

const themes: Record<string, PanelTheme> = {
  sumi: { name: '琥珀金', glow: '#f6c94e', deep: '#a8730f', halo: '#e8885a' },
  siamese: { name: '冰蓝', glow: '#7fd0f7', deep: '#2b82bd', halo: '#b9b4f5' },
  orange: { name: '蜜橘', glow: '#ffab52', deep: '#c0620e', halo: '#ffd36b' },
  lihua: { name: '翡翠', glow: '#7fd66b', deep: '#3b8a37', halo: '#e9a35c' },
  shorthair: { name: '雾蓝', glow: '#9bbde3', deep: '#46709f', halo: '#c9d3e6' },
  calico: { name: '樱粉', glow: '#f7a6bb', deep: '#c4507a', halo: '#ffc98a' },
  tuxedo: { name: '青柠', glow: '#b5e655', deep: '#5a8a16', halo: '#79d7c8' },
  ragdoll: { name: '薰衣', glow: '#b3a0ea', deep: '#6a54b6', halo: '#8fcaf5' },
  orangeWhite: { name: '薄荷', glow: '#6fcbbd', deep: '#22857a', halo: '#f5c26b' },
};

export const themeOf = (id: string): PanelTheme => themes[id] ?? themes.sumi;

/** 写到某个元素上，CSS 里的光晕、开关、滑块都跟着变（@property 让颜色平滑过渡）。 */
export function paintTheme(el: HTMLElement, id: string) {
  const t = themeOf(id);
  el.style.setProperty('--pet', t.glow);
  el.style.setProperty('--pet-deep', t.deep);
  el.style.setProperty('--pet-halo', t.halo);
}
