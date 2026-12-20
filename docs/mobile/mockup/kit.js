const I = (name, size = 22, cls = '', stroke = 1.8) =>
  `<svg class="i ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ''}</svg>`;

const hues = [25, 60, 95, 150, 185, 220, 250, 280, 310, 345];

function hash(seed) {
  let value = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    value ^= seed.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function gradient(seed) {
  const value = hash(seed);
  const from = hues[value % hues.length];
  const to = from + 10 + ((value >>> 8) % 20);
  const angle = 90 + ((value >>> 16) % 4) * 45;
  return `linear-gradient(${angle}deg, oklch(0.8 0.07 ${from}), oklch(0.66 0.1 ${to}))`;
}

function hueOf(seed) {
  return hues[hash(seed) % hues.length];
}

const av = (seed, size = 36, { sq = false, on = false } = {}) =>
  `<span class="av" style="width:${size}px;height:${size}px;border-radius:${sq ? Math.round(size * 0.28) : size / 2}px;background:${gradient(seed)}">${on ? '<i class="pres"></i>' : ''}</span>`;

const stack = (seeds, size = 20) =>
  `<span class="stack">${seeds.map((seed) => av(seed, size)).join('')}</span>`;

const statuses = {
  backlog: ['circle-dashed', '--s-backlog', 'Backlog'],
  todo: ['circle', '--s-todo', 'Todo'],
  progress: ['circle-dot', '--s-progress', 'In Progress'],
  review: ['circle-dot', '--s-review', 'In Review'],
  done: ['circle-check', '--s-done', 'Done'],
  canceled: ['circle-x', '--s-canceled', 'Canceled'],
};

const st = (key, size = 20) =>
  `<span style="color:var(${statuses[key][1]});display:grid">${I(statuses[key][0], size, '', 2)}</span>`;

const priorities = ['No priority', 'Urgent', 'High', 'Medium', 'Low'];

function pri(priority, size = 18) {
  if (priority === 1)
    return `<span style="color:var(--destructive);display:grid">${I('octagon-alert', size, '', 2)}</span>`;
  const shapes =
    priority === 0
      ? [3, 7, 11].map(
          (x) =>
            `<rect x="${x - 1}" y="7.25" width="2.5" height="1.5" rx="0.5" fill="currentColor" opacity="0.6"/>`,
        )
      : [4, 7, 10].map(
          (height, index) =>
            `<rect x="${2 + index * 4.5}" y="${13 - height}" width="3" height="${height}" rx="0.75" fill="currentColor" opacity="${index < 5 - priority ? 0.85 : 0.22}"/>`,
        );
  return `<svg class="i" width="${size}" height="${size}" viewBox="0 0 16 16" style="color:var(--fg)" aria-hidden="true">${shapes.join('')}</svg>`;
}

const ring = (percent, size = 22) => {
  const radius = 9;
  const length = 2 * Math.PI * radius;
  const color = percent === 100 ? 'var(--success)' : 'var(--fg)';
  return `<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="${radius}" fill="none" stroke="var(--field)" stroke-width="3"/><circle cx="12" cy="12" r="${radius}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-dasharray="${(length * percent) / 100} ${length}" transform="rotate(-90 12 12)"/></svg>`;
};

const projectIcon = (hue, size = 22) =>
  `<span style="color:oklch(0.62 0.14 ${hue});display:grid">${I('hexagon', size, '', 2)}</span>`;

const appIcon = `<svg viewBox="100 100 824 824" aria-hidden="true"><rect x="100" y="100" width="824" height="824" fill="#18181b"/><circle cx="404" cy="512" r="150" fill="none" stroke="#fafafa" stroke-width="72"/><path d="M 752 404 A 150 150 0 1 0 752 620" fill="none" stroke="#fafafa" stroke-width="72" stroke-linecap="round"/></svg>`;

const signal = `<svg width="19" height="12" viewBox="0 0 19 12" aria-hidden="true"><rect x="0" y="8" width="3.2" height="4" rx="1" fill="currentColor"/><rect x="5" y="5.5" width="3.2" height="6.5" rx="1" fill="currentColor"/><rect x="10" y="3" width="3.2" height="9" rx="1" fill="currentColor"/><rect x="15" y="0" width="3.2" height="12" rx="1" fill="currentColor"/></svg>`;
const wifi = `<svg width="17" height="12" viewBox="0 0 17 12" aria-hidden="true"><path d="M8.5 2.3c2.5 0 4.8.95 6.5 2.6l1.3-1.3C14.2 1.55 11.5.45 8.5.45S2.8 1.55.7 3.6L2 4.9c1.7-1.65 4-2.6 6.5-2.6Zm0 3.5c1.55 0 3 .6 4.05 1.6l1.3-1.3A7.6 7.6 0 0 0 8.5 3.95c-2.05 0-3.95.8-5.35 2.15l1.3 1.3A5.8 5.8 0 0 1 8.5 5.8Zm0 3.5c.65 0 1.25.25 1.7.65L8.5 11.65 6.8 9.95c.45-.4 1.05-.65 1.7-.65Z" fill="currentColor"/></svg>`;
const battery = `<svg width="27" height="13" viewBox="0 0 27 13" aria-hidden="true"><rect x="0.5" y="0.5" width="23" height="12" rx="3.8" fill="none" stroke="currentColor" opacity="0.4"/><rect x="2" y="2" width="20" height="9" rx="2.5" fill="currentColor"/><path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" fill="currentColor" opacity="0.45"/></svg>`;

const sb = ({ white = false } = {}) =>
  `<div class="sb${white ? ' white' : ''}"><div class="l">9:41</div><div class="r">${signal}${wifi}${battery}</div></div>`;

const padSb = () =>
  `<div class="sb"><div class="l">9:41&nbsp;&nbsp;Mon Dec 21</div><div class="r">${wifi}${battery}</div></div>`;

const back = () => `<span class="g gb">${I('chevron-left', 24, '', 2.2)}</span>`;
const close = () => `<span class="g gb">${I('x', 22, '', 2.2)}</span>`;
const done = (icon = 'check') => `<span class="g gb prom">${I(icon, 22, '', 2.4)}</span>`;
const cap = (...items) =>
  `<span class="g gc">${items.map((item) => `<span>${item}</span>`).join('')}</span>`;

const tb = ({
  l = '<span class="spacer"></span>',
  m = '',
  r = '<span class="spacer"></span>',
  st: subtitle = '',
} = {}) =>
  `<div class="tb">${l}<div class="mid">${m ? `<div class="t">${m}</div>` : ''}${subtitle ? `<div class="st">${subtitle}</div>` : ''}</div>${r}</div>`;

const gh = (label, count) =>
  `<div class="gh">${label}${count !== undefined ? `<span class="n">${count}</span>` : ''}</div>`;

const row = (icon, label, { u = false, r = false, tr = '', node = false } = {}) =>
  `<div class="row${u ? ' u' : ''}${r ? ' r' : ''}"><span class="ic">${node ? icon : I(icon, 22)}</span><span class="lbl">${label}</span>${tr ? `<span class="tr">${tr}</span>` : ''}</div>`;

const cnt = (count) => `<span class="cnt">${count}</span>`;
const chev = () => `<span class="faint">${I('chevron-right', 18, '', 2.2)}</span>`;

const tabs = (active, { badge = 3, search = false } = {}) =>
  search
    ? `<div class="tabs"><span class="g search" style="width:62px">${I('house', 24)}</span><span class="g bar" style="padding:0 18px;align-items:center;gap:10px;font-size:17px">${I('search', 20, 'muted', 2)}<span style="flex:1;display:flex;align-items:center">push<span class="caret" style="opacity:0"></span></span><span class="faint">${I('circle-x', 20)}</span></span></div>`
    : `<div class="tabs"><div class="g bar">${[
        ['home', 'house', 'Home'],
        ['inbox', 'inbox', 'Inbox'],
        ['issues', 'circle-user-round', 'My issues'],
      ]
        .map(
          ([key, icon, label]) =>
            `<div class="tab${active === key ? ' on' : ''}">${I(icon, 24, '', active === key ? 2.1 : 1.8)}${label}${key === 'inbox' && badge ? `<span class="tbadge">${badge}</span>` : ''}</div>`,
        )
        .join('')}</div><span class="g search">${I('search', 24)}</span></div>`;

const keys = (letters) =>
  letters
    .split('')
    .map((key) => `<span class="k">${key}</span>`)
    .join('');

function kb({ type = 'text', sug = ['the', 'I', 'and'], password = false } = {}) {
  const top = password
    ? `<div class="sug pw">${I('key-round', 18)}<span style="flex:none"><b>mino@acme.example</b> <span class="muted">for acme.example</span></span></div>`
    : `<div class="sug">${sug.map((word) => `<span>${word}</span>`).join('')}</div>`;
  const last =
    type === 'url'
      ? `<span class="k s w1">123</span><span class="k sm" style="width:52px">.</span><span class="k sm" style="width:52px">/</span><span class="k s sm" style="width:72px">.com</span><span class="k s go">go</span>`
      : `<span class="k s w1">123</span><span class="k s w1">${I('smile', 22, '', 1.6)}</span><span class="k sp"></span><span class="k s go">${type === 'send' ? 'send' : 'return'}</span>`;
  return `<div class="kb">${top}<div class="rows">
    <div class="kr">${keys('qwertyuiop')}</div>
    <div class="kr">${keys('asdfghjkl')}</div>
    <div class="kr"><span class="k s w1">${I('arrow-big-up', 22, '', 1.6)}</span><span style="width:6px"></span>${keys('zxcvbnm')}<span style="width:6px"></span><span class="k s w1">${I('delete', 22, '', 1.6)}</span></div>
    <div class="kr">${last}</div>
  </div><div class="bot">${I('globe', 26, '', 1.6)}${I('mic', 26, '', 1.6)}</div></div>`;
}

const msg = ({ who, name, time, text = '', cont = false, bot = false, extra = '', cls = '' }) =>
  cont
    ? `<div class="m c ${cls}"><div class="b">${text ? `<div class="tx">${text}</div>` : ''}${extra}</div></div>`
    : `<div class="m ${cls}">${av(who, 36, { sq: bot })}<div class="b"><div class="h">${name}${bot ? '<span class="tag">BOT</span>' : ''}<span class="tm">${time}</span></div>${text ? `<div class="tx">${text}</div>` : ''}${extra}</div></div>`;

const mention = (name) => `<span class="mention">@${name}</span>`;

const composer = (placeholder, { value = '', keyboard = false, send = false } = {}) =>
  `<div class="comp" style="${keyboard ? 'bottom:336px;padding-bottom:8px' : ''}"><span class="g gb">${I('plus', 24, '', 2)}</span><div class="g field">${
    value
      ? `<span class="val">${value}<span class="caret"></span></span>`
      : `<span style="flex:1">${placeholder}</span>`
  }${send ? `<span class="send">${I('arrow-up', 20, '', 2.6)}</span>` : ''}</div></div>`;

const phone = (body, { cls = '' } = {}) =>
  `<div class="device phone ${cls}"><div class="island"></div>${body}<div class="homeind"></div></div>`;
const pad = (body, { cls = '' } = {}) =>
  `<div class="pad-wrap"><div class="device pad ${cls}">${body}<div class="homeind"></div></div></div>`;
