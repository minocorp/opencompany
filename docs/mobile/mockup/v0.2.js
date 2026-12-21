Object.assign(ICONS, {
  play: '<path d="M6 4.5v15a1 1 0 0 0 1.5.86l12.6-7.5a1 1 0 0 0 0-1.72L7.5 3.64A1 1 0 0 0 6 4.5Z" fill="currentColor" stroke="none"/>',
  'eye-off':
    '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
  phone:
    '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  'file-plus':
    '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M9 15h6"/><path d="M12 18v-6"/>',
  download:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  share:
    '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m16 6-4-4-4 4"/><path d="M12 2v13"/>',
  'chevrons-up-down': '<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>',
});

const NOTES = 'notes-bot';

const scene = (seed) => {
  const hue = hueOf(seed);
  return `radial-gradient(70% 60% at 28% 30%, oklch(0.84 0.08 ${hue}), transparent 70%), radial-gradient(60% 70% at 80% 85%, oklch(0.5 0.11 ${hue + 50}), transparent 70%), linear-gradient(160deg, oklch(0.64 0.08 ${hue + 20}), oklch(0.38 0.06 ${hue + 70}))`;
};

const toggle = (on) => `<span class="toggle${on ? ' on' : ''}"></span>`;

const field = (
  label,
  value,
  { chevron = false, area = false, faint = false, error = '', lead = '' } = {},
) =>
  `<div class="bf${error ? ' bad' : ''}"><div class="lb">${label}</div><div class="in${area ? ' area' : ''}">${lead}<span class="grow${faint ? ' faint' : ''}">${value}</span>${chevron ? `<span class="chev2">${I('chevrons-up-down', 16, '', 2)}</span>` : ''}</div>${error ? `<div class="err">${error}</div>` : ''}</div>`;

const check = (label, on) =>
  `<div class="bf check"><span class="lbl">${label}</span>${toggle(on)}</div>`;

const result = (text, ok = true) =>
  `<div class="res ${ok ? 'ok' : 'bad'}">${I(ok ? 'circle-check' : 'circle-alert', 16, '', 2.2)}<span>${text}</span></div>`;

const chat = ({
  title = `${I('hash', 17, 'muted', 2.2)}engineering`,
  sub = '12 members',
  right = cap(I('headphones', 22), I('ellipsis', 22)),
  body,
  comp = composer('Message #engineering'),
  bottom = 110,
}) =>
  `${sb()}<div class="edge"></div>${tb({ l: back(), m: title, st: sub, r: right })}<div class="msgs" style="bottom:${bottom}px;top:0">${body}</div>${comp}`;

const overSheet = (base, inner, { top = 62, cls = '' } = {}) =>
  `<div style="position:absolute;inset:0">${base}</div><div class="dim"></div><div class="sheet ${cls}" style="top:${top}px"><div class="grab"></div>${inner}</div>`;

const sh = (l, t, r) => `<div class="sh">${l}<div class="t">${t}</div>${r}</div>`;

const ir = (lead, label, { val = '', cls = '' } = {}) =>
  `<div class="ir ${cls}">${lead}<span class="lbl">${label}</span>${val ? `<span class="val">${val}</span>` : ''}</div>`;

const dark = (body, cls) =>
  `<div class="t-dark" style="display:contents">${phone(body, { cls })}</div>`;

const wring = (percent, size = 26) => {
  const radius = 9;
  const length = 2 * Math.PI * radius;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="${radius}" fill="none" stroke="rgb(255 255 255 / 0.35)" stroke-width="3"/><circle cx="12" cy="12" r="${radius}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-dasharray="${(length * percent) / 100} ${length}" transform="rotate(-90 12 12)"/></svg>`;
};

const deployCard = ({ pending = false } = {}) =>
  `<div class="botcard">
    <div class="bt">Deploy push-relay</div>
    <div class="fields"><div>Commit<b>4a92b12</b></div><div>Checks<b style="color:var(--success)">Passed</b></div></div>
    <div class="${pending ? 'locked' : ''}">
      ${field('Environment', 'production', { chevron: true })}
      ${field('Note', 'Ships the VoIP endpoints for call ringing', { area: true })}
      ${check('Post in #launch', true)}
    </div>
    <div class="btnrow"><span class="btn primary">${pending ? '<span class="spin"></span>' : ''}Deploy</span><span class="btn${pending ? ' locked' : ''}">Cancel</span></div>
  </div>`;

const issueRow = (status, title, meta, priority, who) =>
  `<div class="r2"><span class="ic">${st(status, 22)}</span><div class="main"><div class="t1 one">${title}</div><div class="t2">${meta}</div></div><div class="side" style="flex-direction:row;gap:8px;align-items:center">${pri(priority)}${who ? av(who, 22) : `<span class="faint">${I('circle-user-round', 22)}</span>`}</div></div>`;

const pageBody = ({ editing = false } = {}) =>
  `${sb()}<div class="edge"></div>${tb({
    l: back(),
    r: editing
      ? `${cap(stack([SAM, MINA], 26))}${done()}`
      : cap(stack([SAM, MINA], 26), I('ellipsis', 22)),
  })}<div class="scroll"><div class="obj">
    <div class="ptitle"><span style="margin-right:10px">🚀</span>iOS release checklist</div>
    <div class="prose" style="margin-top:12px"><p>Everything that has to be true before we send 0.2 to App Store review.</p></div>
    <div class="h2">Before upload</div>
    <div class="todo done"><span class="cb on">${I('check', 15, '', 3)}</span><span class="tt">TestFlight build 0.2.0</span></div>
    <div class="todo done"><span class="cb on">${I('check', 15, '', 3)}</span><span class="tt">Korean strings reviewed</span></div>
    <div class="todo"><span class="cb"></span><span class="tt">Screenshots in English and Korean</span></div>
    <div class="todo"><span class="cb"></span><span class="tt">${editing ? `Privacy labels, ask @sa<span class="caret"></span>` : 'Privacy labels'}</span></div>
  </div></div>`;

const callBase = ({ knock = false, captions = false } = {}) =>
  `${sb({ white: true })}${tb({
    l: `<span class="g gb">${I('chevron-down', 24, '', 2.2)}</span>`,
    m: '#engineering',
    st: '12:04 · 4 people',
    r: `<span class="g gb">${I('user-plus', 22)}</span>`,
  })}${
    knock
      ? `<div class="knock g">${av(ALEX, 36)}<div class="main"><b>Alex Chen</b><br><span style="opacity:0.7">wants to join</span></div><span class="btn">Deny</span><span class="btn primary">Let in</span></div>`
      : ''
  }<div class="tiles${knock ? ' two' : ''}">
    <div class="tile" style="background:radial-gradient(80% 70% at 40% 35%, oklch(0.55 0.05 60), transparent 70%), radial-gradient(60% 60% at 70% 80%, oklch(0.35 0.04 250), transparent 70%), oklch(0.25 0.02 70)"><span class="nm">Sam Lee</span></div>
    <div class="tile speak">${av(MINA, 76)}<span class="nm">Mina Kim</span></div>
    <div class="tile">${av(JIWOO, 76)}<span class="nm">${I('mic-off', 13, '', 2.4)}Jiwoo Park</span></div>
    <div class="tile">${av(NOTES, 76, { sq: true })}<span class="nm">Notes bot</span></div>
  </div>
  ${captions ? `<div class="caps"><b>Mina Kim</b>Let’s ship the relay before lunch, then cut 0.2.</div>` : ''}
  <div class="ctrls g"><span>${I('mic', 26)}</span><span class="off">${I('video-off', 26)}</span><span>${I('volume-2', 26)}</span><span>${I('ellipsis', 26)}</span><span class="red">${I('phone-off', 26)}</span></div>`;

const ko = (html, pairs) => pairs.reduce((text, [from, to]) => text.split(from).join(to), html);

const homeKo = () =>
  ko(homeBody(), [
    ['<span class="lbl">Projects</span>', '<span class="lbl">프로젝트</span>'],
    ['<span class="lbl">Calls</span>', '<span class="lbl">통화</span>'],
    ['</i>Live</span>', '</i>진행 중</span>'],
    ['<div class="gh">Favorites', '<div class="gh">즐겨찾기'],
    ['<div class="gh">Channels', '<div class="gh">채널'],
    ['<div class="gh">Direct messages', '<div class="gh">다이렉트 메시지'],
    ['<div class="gh">Teams', '<div class="gh">팀'],
    ['</svg>Home<', '</svg>홈<'],
    ['</svg>Inbox<', '</svg>인박스<'],
    ['</svg>My issues<', '</svg>내 이슈<'],
  ]);

const nextScreens = [
  {
    group: 'Bot messages',
    note: '봇이 보낸 opencompany/1 스펙을 SwiftUI 부품으로 그린다. 모르는 부품이 하나라도 있으면 웹처럼 본문 글을 대신 보인다. 결과는 떠다니는 토스트 없이 카드 바로 아래 한 줄로 남는다.',
    items: [
      {
        name: 'Bot card with inputs',
        note: 'Select, TextInput, Checkbox, Actions가 시스템 부품이 된다. 누르면 그 버튼 안에 진행 표시가 돌고, 답이 올 때까지 카드의 입력이 잠긴다.',
        html: () =>
          phone(
            chat({
              body: `<div class="day">Today</div>
                ${msg({ who: SAM, name: 'Sam Lee', time: '10:02', text: 'Relay tests are green. Can we ship 0.2.0?' })}
                ${msg({ who: BOT, name: 'Release bot', time: '10:05', bot: true, text: 'Pick where it goes.', extra: deployCard({ pending: true }) })}`,
            }),
          ),
      },
      {
        name: 'Result and confirmation',
        note: '봇이 돌려준 글은 카드 아래 한 줄(성공은 초록 표시, 실패는 빨간 글). confirm이 있는 버튼은 누른 자리에서 확인(confirmationDialog)이 뜨고, danger는 빨간 동작이다.',
        html: () =>
          phone(
            `${chat({
              body: `<div class="day">Today</div>
              ${msg({
                who: BOT,
                name: 'Release bot',
                time: '10:05',
                bot: true,
                extra: `<div class="botcard"><div class="bt">Deployed push-relay 0.2.0</div><div class="fields"><div>Environment<b>production</b></div><div>Approved by<b>Sam Lee</b></div></div></div>${result('Live on 2 pods in 42s')}`,
              })}
              ${msg({
                who: BOT,
                name: 'Release bot',
                time: '10:09',
                bot: true,
                extra: `<div class="botcard"><div class="bt">Error rate rose to 2.1%</div><div class="fields"><div>Since<b>10:07</b></div><div>Previous<b>0.1.4</b></div></div><div class="btnrow"><span class="btn danger">Roll back</span><span class="btn">Open logs</span></div></div>`,
              })}`,
            })}<div class="menu g gs confirm" style="left:62px;top:598px"><div class="ct">push-relay goes back to 0.1.4 on every pod.</div><div class="mi red"><span class="l">Roll back production</span></div></div>`,
          ),
      },
      {
        name: 'Bot form',
        note: '도구가 폼을 돌려주면 시트로 연다. 봇이 준 오류는 그 필드 바로 아래. 사람, 채널, 이슈, 팀을 고르는 Select는 저장소를 찾는 시트다.',
        html: () =>
          phone(
            overSheet(
              chat({
                body: `${msg({ who: BOT, name: 'Release bot', time: '10:05', bot: true, extra: deployCard() })}`,
              }),
              `${sh(close(), 'File a bug', '<span class="spacer"></span>')}
              <div style="padding:0 16px">
                <div class="muted" style="display:flex;align-items:center;gap:8px;font-size:15px">${av(BOT, 20, { sq: true })}Release bot</div>
                <div style="background:var(--field);border-radius:20px;padding:2px 14px 16px;margin-top:12px">
                  ${field('Title', 'Badge stays after reading on desktop')}
                  ${field('Team', 'Engineering', { chevron: true, lead: av('engineering', 22, { sq: true }) })}
                  ${field('Priority', 'High', { chevron: true, lead: pri(2) })}
                  ${field('Steps', 'How do you make it happen?', { area: true, faint: true, error: 'Add steps so we can reproduce it.' })}
                </div>
                <div class="btn primary wide" style="margin-top:16px">File bug</div>
              </div>`,
              { top: 150 },
            ),
          ),
      },
      {
        name: 'App in a message',
        note: 'MCP App은 저장소 없는 WKWebView에 웹과 같은 CSP로 띄운다. 높이는 앱이 알려 준 대로(40–640pt). 살아 있는 웹뷰는 셋까지, 화면 밖은 스냅숏.',
        html: () =>
          phone(
            chat({
              body: `<div class="day">Today</div>
                ${msg({
                  who: BOT,
                  name: 'Release bot',
                  time: '10:32',
                  bot: true,
                  text: 'Here’s this week.',
                  extra: `<div class="appf"><div class="ah">Deploys<span class="muted">Dec 14 – 20</span></div>
                    <div class="kpis"><div><b>14</b>Deploys</div><div><b>1</b>Failed</div><div><b>3m 12s</b>Median</div></div>
                    <div class="bars">${[40, 62, 55, 80, 30, 70, 48].map((height, index) => `<i class="${index === 4 ? 'fail' : ''}" style="height:${height}%"></i>`).join('')}</div>
                    <div class="axis">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => `<span>${day}</span>`).join('')}</div></div>`,
                })}
                ${msg({ who: SAM, name: 'Sam Lee', time: '10:34', text: 'Friday was the certificate rotation. Fixed since.' })}`,
            }),
          ),
      },
      {
        name: 'Only visible to you',
        note: '나만 보는 답은 맨 아래 옅은 칸, 닫거나 24시간 뒤 사라진다. 봇이 쓰는 중인 글은 끝에 깜박이는 점, 입력 중 줄에는 작업 중.',
        html: () =>
          phone(
            chat({
              body: `<div class="day">Today</div>
                ${msg({ who: MINA, name: 'Mina Kim', time: '11:02', text: `${mention('Notes bot')} summarize today for the people who were out?` })}
                ${msg({
                  who: NOTES,
                  name: 'Notes bot',
                  time: '11:02',
                  bot: true,
                  text: 'The relay moved to its own domain and 0.10.0 shipped. TestFlight 0.1.0 is out to the team. Still open: the badge after reinstall and<span class="streamdot"></span>',
                })}
                <div class="eph"><div class="eh">${I('eye-off', 14, '', 2)}Only visible to you<span class="x">Dismiss</span></div>
                  ${msg({ who: BOT, name: 'Release bot', time: '11:03', bot: true, text: '2 deploys are waiting for your approval.', extra: '<div class="btnrow" style="margin-top:10px"><span class="btn primary sm">Review</span><span class="btn sm">Later</span></div>' })}
                </div>
                <div class="typing"><span class="dots"><i></i><i></i><i></i></span>Notes bot is working</div>`,
            }),
          ),
      },
      {
        name: 'Bot tools',
        note: '봇이 메시지 도구를 등록하면 메시지 메뉴 맨 아래 Bots 칸에 봇 이름과 함께. 이슈의 … 메뉴도 같다. 결과는 봇 카드와 같은 방식.',
        html: () =>
          phone(`<div class="blurbase" style="position:absolute;inset:0">${channelBody().replace(sb(), '')}</div><div class="dim"></div>${sb()}
            <div style="position:absolute;left:16px;right:16px;top:206px;z-index:90;background:var(--popover);border-radius:22px;padding:4px 0 10px">${msg({ who: MINA, name: 'Mina Kim', time: '10:11', text: 'Quick reply from the lock screen works too 🎉' })}</div>
            <div class="menu g gs" style="left:16px;top:316px">
              <div class="mi"><span class="l">Reply in thread</span>${I('message-square', 20)}</div>
              <div class="mi"><span class="l">Copy text</span>${I('copy', 20)}</div>
              <div class="mi"><span class="l">Copy link</span>${I('link', 20)}</div>
              <div class="mi"><span class="l">Mark unread</span>${I('mail', 20)}</div>
              <div class="gap"></div>
              <div class="mh">Bots</div>
              <div class="mi tall"><span class="l">Summarize thread<small>Notes bot</small></span>${av(NOTES, 24, { sq: true })}</div>
              <div class="mi tall"><span class="l">File as issue<small>Release bot</small></span>${av(BOT, 24, { sq: true })}</div>
            </div>`),
      },
      {
        name: 'Bot home',
        note: '봇 DM에 홈이 있으면 제목 아래 Messages·Home. Home은 봇이 만든 앱 화면을 전체 높이로 띄운다.',
        html: () =>
          phone(`${sb()}<div class="edge"></div>${tb({ l: back(), m: 'Release bot', st: 'Bot', r: cap(I('ellipsis', 22)) })}<div class="scroll">
            <div class="seg"><span>Messages</span><span class="on">Home</span></div>
            <div class="kpis" style="padding:16px 16px 0"><div><b>14</b>Deploys</div><div><b>1</b>Failed</div><div><b>2</b>Waiting</div></div>
            <div class="bars" style="padding:16px 16px 6px">${[40, 62, 55, 80, 30, 70, 48].map((height, index) => `<i class="${index === 4 ? 'fail' : ''}" style="height:${height}%"></i>`).join('')}</div>
            <div class="axis" style="padding:0 16px 4px">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => `<span>${day}</span>`).join('')}</div>
            ${gh('Waiting for approval', 2)}
            <div class="r2" style="align-items:center"><span class="ic">${av(SAM, 28)}</span><div class="main"><div class="t1 one">push-relay 0.2.0 → production</div><div class="t2">Sam Lee · 4 min ago</div></div><span class="btn primary sm">Approve</span></div>
            <div class="r2" style="align-items:center"><span class="ic">${av(JIWOO, 28)}</span><div class="main"><div class="t1 one">server 0.10.1 → staging</div><div class="t2">Jiwoo Park · 12 min ago</div></div><span class="btn primary sm">Approve</span></div>
            ${gh('Recent')}
            <div class="r2" style="align-items:center"><span class="ic" style="color:var(--success)">${I('circle-check', 24, '', 2)}</span><div class="main"><div class="t1 one">web 0.10.0 → production</div><div class="t2">Yesterday · 3m 02s</div></div></div>
            <div class="r2" style="align-items:center"><span class="ic" style="color:var(--destructive)">${I('circle-x', 24, '', 2)}</span><div class="main"><div class="t1 one">push-relay 0.1.5 → production</div><div class="t2">Fri · rolled back</div></div></div>
          </div>`),
      },
    ],
  },
  {
    group: 'Attachments',
    note: '사진, 카메라, 파일, 붙여넣기, iPad 끌어 놓기. 사진은 긴 변 4096px 이하 JPEG으로 다시 저장하고 위치 정보를 지운다. background URLSession이라 앱을 닫아도 올라간다.',
    items: [
      {
        name: 'Attach menu',
        note: '작성기의 +는 시스템 메뉴. 사진은 PhotosPicker로 10장까지. 서버 한도를 넘는 파일은 고르는 순간 알린다.',
        html: () =>
          phone(`${channelBody()}<div class="menu g gs" style="left:16px;top:634px">
            <div class="mi"><span class="l">Photo Library</span>${I('image', 20)}</div>
            <div class="mi"><span class="l">Take Photo or Video</span>${I('camera', 20)}</div>
            <div class="mi"><span class="l">Choose File</span>${I('folder', 20)}</div>
          </div>`),
      },
      {
        name: 'Uploading',
        note: '고르면 바로 올라가기 시작한다. 원은 진행률, ×는 빼기. 올리는 중에 보내도 outbox가 기다렸다가 같은 id로 한 번만 보낸다.',
        html: () =>
          phone(
            channelBody({
              bottom: 172,
              composerHtml: `<div class="compwrap"><div class="atts">
                <div class="att"><span class="pic" style="background:${scene('ipad-before')}"></span><span class="x">${I('x', 13, '', 3)}</span></div>
                <div class="att"><span class="pic" style="background:${scene('ipad-after')}"></span><span class="veil">${wring(62)}</span><span class="x">${I('x', 13, '', 3)}</span></div>
                <div class="att file">${I('file', 22)}<span class="ext">PDF</span><span class="x">${I('x', 13, '', 3)}</span></div>
              </div>${composer('', { value: 'Before and after', send: true }).replace('class="comp" style="', 'class="comp" style="position:static;padding:0;')}</div>`,
            }).replace('<div class="day">Today</div>', ''),
          ),
      },
      {
        name: 'Photos and files',
        note: '사진 1장은 비율대로, 2–4장은 격자, 5장부터 넷째 칸에 +N. 파일은 종류, 이름, 크기. 영상은 첫 장면 위 재생 버튼.',
        html: () =>
          phone(
            chat({
              body: `${msg({
                who: JIWOO,
                name: 'Jiwoo Park',
                time: '10:14',
                text: 'Before and after on the 13-inch iPad',
                extra: `<div class="pgrid">${['ipad-before', 'ipad-after', 'ipad-dark', 'ipad-ko'].map((seed, index) => `<span style="background:${scene(seed)}">${index === 3 ? '<span class="more">+2</span>' : ''}</span>`).join('')}</div>`,
              })}
              ${msg({ who: SAM, name: 'Sam Lee', time: '10:16', extra: `<div class="fcard"><span class="fi">PDF</span><div><div class="nm">relay-load-test.pdf</div><div class="sz">2.4 MB</div></div></div>` })}
              ${msg({ who: MINA, name: 'Mina Kim', time: '10:18', extra: `<div class="vid" style="background:${scene('ringing-demo')}"><span class="play">${I('play', 24)}</span><span class="len">0:42</span></div>` })}`,
            }),
          ),
      },
      {
        name: 'Photo viewer',
        note: '누르면 전체 화면. 확대, 옆으로 넘기기, 아래로 밀어 닫기. 파일은 Quick Look, 영상은 AVPlayer.',
        html: () =>
          dark(
            `${sb({ white: true })}<div class="vt">${close()}<div class="mid"><b>Jiwoo Park</b>Today 10:14</div><span class="g gb">${I('ellipsis', 22)}</span></div>
            <div class="photo" style="background:${scene('ipad-after')}"></div>
            <div class="strip">${['ipad-before', 'ipad-after', 'ipad-dark', 'ipad-ko', 'ipad-calls', 'ipad-cycles'].map((seed, index) => `<span class="${index === 1 ? 'on' : ''}" style="background:${scene(seed)}"></span>`).join('')}</div>
            <div class="vbar"><span class="g gb">${I('share', 22)}</span><span class="g gb">${I('download', 22)}</span></div>`,
            'viewer',
          ),
      },
    ],
  },
  {
    group: 'Notifications and sharing',
    note: '서버 푸시에 event와 badge를 더한다. 알림 확장이 기기 언어로 글을 만들고, 보낸 사람 얼굴이 붙는 커뮤니케이션 알림으로 바꾼다. 보낸 대화는 시스템에 알려 공유 창 추천에 뜬다.',
    items: [
      {
        name: 'Lock screen in Korean',
        note: '사람이 보낸 것은 얼굴과 작은 앱 아이콘, 이슈는 앱 아이콘. 시스템 문장은 기기 언어, 사람이 쓴 글과 이름은 그대로. 배지는 서버가 준 인박스 수.',
        html: () =>
          phone(
            `${sb({ white: true })}<div class="clock"><div class="d">12월 21일 월요일</div><div class="t">9:41</div></div>
            <div class="noti g gs" style="top:448px"><div class="face">${av(SAM, 38)}<span class="mini">${appIcon}</span></div><div class="main"><div class="hd"><span>#engineering</span><span class="tm">지금</span></div><div class="tx"><b>Sam Lee:</b> @Mino 릴레이 로그 좀 봐 줄 수 있어요?</div></div></div>
            <div class="noti g gs" style="top:552px"><div class="face">${av(MINA, 38)}<span class="mini">${appIcon}</span></div><div class="main"><div class="hd"><span>Mina Kim</span><span class="tm">2분 전</span></div><div class="tx">새 빌드에서 통화 벨 울리는 거 확인했어요</div></div></div>
            <div class="noti g gs" style="top:635px"><div class="ai appicon" style="width:38px;height:38px;border-radius:9px;box-shadow:none">${appIcon}</div><div class="main"><div class="hd"><span>ENG-148</span><span class="tm">9분 전</span></div><div class="tx"><b>Jiwoo Park</b>님이 배정했어요: Badge count after reinstall</div></div></div>
            <div class="lockbtn" style="left:46px">${I('flashlight', 22)}</div><div class="lockbtn" style="right:46px">${I('camera', 22)}</div>`,
            { cls: 'lock' },
          ),
      },
      {
        name: 'Share suggestions',
        note: '맨 윗줄은 자주 보낸 대화. 누르면 v0.1의 Send to가 그 대화를 고른 채 열린다. 첨부는 확장이 outbox에 넣고 background로 올린 뒤 앱이 보낸다.',
        html: () => {
          const person = (face, label) =>
            `<div><span class="p">${face}<span class="badge">${appIcon}</span></span>${label}</div>`;
          const app = (icon, label) => `<div><span class="ai">${icon}</span>${label}</div>`;
          const tile = (color, icon) =>
            `<span style="display:grid;place-items:center;width:100%;height:100%;background:${color};color:#fff">${I(icon, 30, '', 2)}</span>`;
          return phone(`<div style="position:absolute;inset:0;background:${scene('share-photo')}"></div><div class="dim"></div>${sb({ white: true })}<div class="sharesheet g gs">
            <div class="item"><span style="width:52px;height:52px;border-radius:10px;flex:none;background:${scene('share-photo')}"></span><div style="flex:1"><div style="font-size:15px;font-weight:600">IMG_2041</div><div class="muted" style="font-size:13px;margin-top:2px">Photo · 2.1 MB</div></div>${close()}</div>
            <div class="people" style="border-top:1px solid var(--field);">
              ${person(av(SAM, 60), 'Sam Lee')}
              ${person(`<span class="hashav">${I('hash', 26, '', 2)}</span>`, 'engineering')}
              ${person(av(MINA, 60), 'Mina Kim')}
              ${person(`<span class="hashav">${I('hash', 26, '', 2)}</span>`, 'design')}
            </div>
            <div class="apps">
              ${app(appIcon, 'opencompany')}
              ${app(tile('oklch(0.72 0.19 150)', 'message-square'), 'Messages')}
              ${app(tile('oklch(0.62 0.18 255)', 'mail'), 'Mail')}
              ${app(tile('oklch(0.8 0.15 85)', 'pencil'), 'Notes')}
            </div>
            <div class="ilist" style="margin-top:22px">${ir('', 'Copy', { val: I('copy', 20) })}${ir('', 'Save Image', { val: I('download', 20) })}</div>
          </div>`);
        },
      },
    ],
  },
  {
    group: 'Calls',
    note: 'LiveKit Swift SDK와 CallKit. /calls/available이 false면 통화 버튼을 숨긴다. DM 통화만 PushKit으로 울린다. 화면은 항상 어둡다.',
    items: [
      {
        name: 'Incoming DM call',
        note: 'VoIP 푸시를 풀어 바로 CallKit에 보고한다. 앱이 꺼져 있어도, 잠겨 있어도 시스템 통화 화면. 다른 기기에서 받거나 끝나면 여기서도 멈춘다.',
        html: () =>
          dark(
            `${sb({ white: true })}<div class="who"><div class="sub">opencompany Audio</div><div class="nm">Sam Lee</div></div>
            <div class="minor"><div><span class="b">${I('clock', 24)}</span>Remind Me</div><div><span class="b">${I('message-square', 24)}</span>Message</div></div>
            <div class="acts"><div><span class="b no">${I('phone-off', 32)}</span>Decline</div><div><span class="b yes">${I('phone', 32)}</span>Accept</div></div>`,
            'ring',
          ),
      },
      {
        name: 'Captions and a join request',
        note: '링크로 오는 사람은 위 배너에서 그 자리에서 들인다. 자막은 transcribing일 때 아래 띠. 아래 막대는 마이크, 카메라, 오디오 경로, 더 보기, 끊기.',
        html: () => dark(callBase({ knock: true, captions: true }), 'call'),
      },
      {
        name: 'Call details',
        note: '더 보기 시트. Chat은 통화 채팅, People은 사람과 봇. 듣는 봇은 여기서 음소거하거나 내보내고, 새 봇을 부른다.',
        html: () =>
          dark(
            `<div class="blurbase" style="position:absolute;inset:0">${callBase()}</div><div class="dim"></div>${sb({ white: true })}<div class="sheet" style="top:300px"><div class="grab"></div>
              ${sh(close(), '#engineering', '<span class="spacer"></span>')}
              <div class="seg" style="margin:0 16px 6px"><span>Chat</span><span class="on">People</span></div>
              ${gh('In the call', 3)}
              <div class="r2" style="align-items:center"><span class="ic">${av(SAM, 32)}</span><div class="main"><div class="t1 one">Sam Lee</div></div></div>
              <div class="r2" style="align-items:center"><span class="ic">${av(MINA, 32)}</span><div class="main"><div class="t1 one">Mina Kim</div><div class="t2" style="color:var(--success)">Speaking</div></div></div>
              <div class="r2" style="align-items:center"><span class="ic">${av(JIWOO, 32)}</span><div class="main"><div class="t1 one">Jiwoo Park</div></div><span class="muted">${I('mic-off', 20)}</span></div>
              ${gh('Bots')}
              <div class="r2" style="align-items:center"><span class="ic">${av(NOTES, 32, { sq: true })}</span><div class="main"><div class="t1 one">Notes bot</div><div class="t2">Listening · writes notes when it ends</div></div><span class="muted">${I('ellipsis', 22)}</span></div>
              <div class="r2" style="align-items:center"><span class="ic" style="width:32px;height:32px;border-radius:9px;background:var(--field);display:grid;place-items:center">${I('plus', 20, '', 2)}</span><div class="main"><div class="t1 one">Invite a bot</div></div></div>
            </div>`,
            'call',
          ),
      },
    ],
  },
  {
    group: 'Pages',
    note: '읽기는 네이티브 그대로. 편집을 누르면 같은 자리에서 서버의 /embed/editor가 WKWebView로 열린다. 소켓은 네이티브가 bearer 헤더로 대신 열어서 웹뷰에는 토큰이 없다.',
    items: [
      {
        name: 'Page details',
        note: '페이지 … 시트. 아이콘(이모지), 이름, 하위 페이지, 링크, 삭제(확인). 버전 기록과 옮기기는 웹에서.',
        html: () =>
          phone(
            overSheet(
              pageBody(),
              `${sh('<span class="spacer"></span>', 'Page', done())}
              <div class="emoji">🚀</div>
              <div style="text-align:center;font-size:15px;font-weight:600;color:var(--info);margin:8px 0 18px">Change icon</div>
              <div class="ilist">${ir('', 'iOS release checklist')}</div>
              <div class="ilist" style="margin-top:20px">
                ${ir(I('file-plus', 22), 'Add subpage')}
                ${ir(I('link', 22), 'Copy link')}
              </div>
              <div class="ilist" style="margin-top:20px">${ir(I('trash-2', 22), 'Delete page', { cls: 'red' })}</div>`,
              { top: 300, cls: 'grouped' },
            ),
          ),
      },
      {
        name: 'Mention while editing',
        note: '편집기가 브리지로 mention(query)를 알리면 키보드 위 막대가 사람 제안 줄로 바뀐다. 고르면 insertMention.',
        html: () =>
          phone(`${pageBody({ editing: true })}
            <div class="sugbar g"><span class="on">${av(SAM, 28)}Sam Lee</span><span>${av('sandra-ito', 28)}Sandra Ito</span><span>${av('sasha-wu', 28)}Sasha Wu</span></div>${kb({ sug: ['sa', 'same', 'said'] })}`),
      },
    ],
  },
  {
    group: 'Cycles',
    note: '서버 변경 없음. GET /teams/{id}/cycles와 cycle.changed 이벤트로 웹과 같은 숫자를 쓴다.',
    items: [
      {
        name: 'Cycles',
        note: '팀 화면의 Cycles 세그먼트. 지금 사이클은 진행 원, 남은 날, 범위·시작·완료 수. 아래로 다음과 지난 사이클.',
        html: () => {
          const cycle = (percent, name, meta) =>
            `<div class="r2" style="align-items:center"><span class="ic">${percent ? ring(percent, 26) : '<svg class="i" width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="var(--field)" stroke-width="3"/></svg>'}</span><div class="main"><div class="t1 one">${name}</div><div class="t2">${meta}</div></div>${chev()}</div>`;
          return phone(`${sb()}<div class="edge"></div>${tb({ l: back(), r: cap(I('ellipsis', 22)) })}<div class="scroll">
            <div class="lt">${av('engineering', 30, { sq: true })}Engineering</div>
            <div class="seg"><span>Issues</span><span class="on">Cycles</span></div>
            ${gh('Current')}
            <div class="cyc"><div class="top">${ring(63, 48)}<div class="main"><div class="nm">Cycle 12</div><div class="dt">Dec 15 – Dec 28 · 7 days left</div></div>${chev()}</div>
              <div class="nums"><div><b>24</b>Scope</div><div><b>6</b>Started</div><div><b>15</b>Completed</div></div></div>
            ${gh('Upcoming')}
            ${cycle(0, 'Cycle 13', 'Dec 29 – Jan 11 · 8 issues')}
            ${cycle(0, 'Cycle 14', 'Jan 12 – Jan 25 · 2 issues')}
            ${gh('Past')}
            ${cycle(91, 'Cycle 11', 'Dec 1 – Dec 14 · 21 of 23 done')}
            ${cycle(100, 'Cycle 10', 'Nov 17 – Nov 30 · 19 of 19 done')}
          </div>${tabs('home')}`);
        },
      },
      {
        name: 'Cycle',
        note: 'Swift Charts 번업. history의 scope, started, completed 세 선. 아래는 상태별 이슈(My issues 부품).',
        html: () => {
          const width = 338;
          const height = 132;
          const max = 28;
          const step = width / 13;
          const line = (values) =>
            values
              .map(
                (value, index) =>
                  `${(index * step).toFixed(1)},${(height - (value / max) * height).toFixed(1)}`,
              )
              .join(' ');
          const scope = [20, 20, 21, 22, 22, 23, 24, 24];
          const started = [2, 5, 8, 11, 14, 17, 19, 21];
          const completed = [0, 1, 3, 6, 8, 11, 13, 15];
          const grid = [0, 0.5, 1]
            .map(
              (part) =>
                `<line x1="0" x2="${width}" y1="${(height * part).toFixed(1)}" y2="${(height * part).toFixed(1)}" stroke="var(--field)" stroke-width="1"/>`,
            )
            .join('');
          const chart = `<svg width="${width}" height="${height + 4}" viewBox="0 -2 ${width} ${height + 4}" aria-hidden="true">${grid}
            <line x1="${(7 * step).toFixed(1)}" x2="${(7 * step).toFixed(1)}" y1="0" y2="${height}" stroke="var(--faint-fg)" stroke-dasharray="3 3"/>
            <polyline points="${line(scope)}" fill="none" stroke="var(--muted-fg)" stroke-width="2" stroke-dasharray="5 4"/>
            <polyline points="${line(started)}" fill="none" stroke="var(--s-progress)" stroke-width="2.5" stroke-linejoin="round"/>
            <polyline points="${line(completed)}" fill="none" stroke="var(--s-done)" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
          return phone(`${sb()}<div class="edge"></div>${tb({ l: back(), m: 'Cycle 12', st: 'Engineering · 7 days left', r: cap(I('ellipsis', 22)) })}<div class="scroll">
            <div class="cyc" style="margin-top:4px"><div class="nums" style="margin-top:0"><div><b>24</b>Scope</div><div><b>6</b>Started</div><div><b>15</b>Completed</div></div>
              <div style="margin-top:14px">${chart}</div>
              <div class="axis" style="padding:6px 0 0"><span>Dec 15</span><span>Today</span><span>Dec 28</span></div>
              <div class="legend" style="padding:10px 0 0"><span><i style="background:var(--muted-fg)"></i>Scope</span><span><i style="background:var(--s-progress)"></i>Started</span><span><i style="background:var(--s-done)"></i>Completed</span></div>
            </div>
            ${gh('In Progress', 3)}
            ${issueRow('progress', 'App badge doesn’t clear after reading on desktop', 'ENG-142 · iOS app', 2, JIWOO)}
            ${issueRow('progress', 'Hocuspocus accepts bearer tokens', 'ENG-144 · iOS app', 3, SAM)}
            ${issueRow('review', 'Encrypt push payloads with the device key', 'ENG-139 · Push relay', 2, MINA)}
            ${gh('Todo', 3)}
            ${issueRow('todo', 'Badge count after reinstall', 'ENG-148 · iOS app', 3, ME)}
            ${issueRow('todo', 'Korean plural rules in the inbox', 'ENG-161 · iOS app', 4, ME)}
          </div>`);
        },
      },
    ],
  },
  {
    group: 'Channels',
    note: '만들기, 둘러보기, 정보, 멤버, 알림 끄기, 나가기, 보관, 그룹 DM(8명까지). 이름 규칙과 권한은 서버가 판단하고 앱은 웹과 같은 규칙으로 미리 정리만 한다.',
    items: [
      {
        name: 'New channel',
        note: 'Home 연필 메뉴의 New channel. 이름, 비공개, 주제, 카테고리, 사람. 오른쪽 위 확인 버튼이 만든다.',
        html: () =>
          phone(
            overSheet(
              homeBody(),
              `${sh(close(), 'New channel', done('arrow-up'))}
              <div class="ilist" style="margin-top:6px">${ir(`<span class="muted" style="display:grid">${I('hash', 22, '', 2)}</span>`, 'release-train')}</div>
              <div class="ihead">Access</div>
              <div class="ilist">${ir(`<span class="muted" style="display:grid">${I('lock', 22)}</span>`, 'Private', { val: toggle(false) })}</div>
              <div class="ifoot">Anyone in Acme can find and join it.</div>
              <div class="ihead">Details</div>
              <div class="ilist">
                ${ir('', 'Topic', { val: '<span class="faint">Optional</span>' })}
                ${ir('', 'Category', { val: `Engineering<span class="chev2">${I('chevrons-up-down', 16, '', 2)}</span>` })}
              </div>
              <div class="ihead">People</div>
              <div class="ilist">${ir(`<span class="muted" style="display:grid">${I('user-plus', 22)}</span>`, 'Add people', { val: `${stack([SAM, JIWOO], 22)}${chev()}` })}</div>`,
              { cls: 'grouped' },
            ),
          ),
      },
      {
        name: 'Channel info',
        note: '채널 제목을 누르면 열린다. 위에 알림 끄기, 사람 추가, 통화. 아래에 멤버, 이름과 주제, 나가기와 보관(권한 있는 사람만).',
        html: () =>
          phone(
            overSheet(
              channelBody(),
              `${sh(close(), '#engineering', '<span class="spacer"></span>')}
              <div class="muted" style="text-align:center;font-size:15px;line-height:20px;padding:0 32px">Push relay, the iOS app and the server</div>
              <div class="qa"><span>${I('bell-off', 22)}Mute</span><span>${I('user-plus', 22)}Add</span><span>${I('headphones', 22)}Call</span></div>
              <div class="ihead">12 members</div>
              <div class="ilist">
                ${ir(av(SAM, 28, { on: true }), 'Sam Lee')}
                ${ir(av(ME, 28), 'Mino', { val: 'You' })}
                ${ir(av(MINA, 28), 'Mina Kim')}
                ${ir('', 'See all', { val: `12${chev()}` })}
              </div>
              <div class="ilist" style="margin-top:20px">${ir(`<span class="muted" style="display:grid">${I('pencil', 22)}</span>`, 'Name and topic', { val: chev() })}</div>
              <div class="ilist" style="margin-top:20px">
                ${ir(I('log-out', 22), 'Leave channel', { cls: 'red' })}
                ${ir(I('archive', 22), 'Archive channel', { cls: 'red' })}
              </div>`,
              { cls: 'grouped' },
            ),
          ),
      },
      {
        name: 'Browse channels',
        note: 'Channels 머리의 See all. 아직 들어가지 않은 공개 채널. 누르면 미리 보고, Join으로 바로 들어간다.',
        html: () => {
          const channel = (name, meta, joined = false) =>
            `<div class="r2" style="align-items:center"><span class="ic" style="width:36px;height:36px;border-radius:18px;background:var(--field);display:grid;place-items:center">${I('hash', 20, '', 2)}</span><div class="main"><div class="t1 one">${name}</div><div class="t2">${meta}</div></div>${joined ? '<span class="muted" style="font-size:15px">Joined</span>' : '<span class="btn sm">Join</span>'}</div>`;
          return phone(`${sb()}<div class="edge"></div>${tb({ l: back(), r: cap(I('plus', 24)) })}<div class="scroll">
            <div class="lt">Channels</div>
            <div class="input" style="margin:6px 16px 8px;width:auto;height:40px;border-radius:20px">${I('search', 18, 'muted', 2)}<span class="faint">Search</span></div>
            ${channel('launch-ops', 'Release coordination · 8 members')}
            ${channel('customer-calls', 'Call notes · 14 members')}
            ${channel('ios-beta', 'TestFlight feedback · 21 members')}
            ${channel('random', 'Anything goes · 32 members')}
            ${channel('design-crit', 'Weekly critique · 9 members')}
            ${channel('engineering', 'Relay, iOS and server · 12 members', true)}
            ${channel('general', 'Company-wide · 34 members', true)}
          </div>`);
        },
      },
    ],
  },
  {
    group: '한국어',
    note: 'String Catalog 하나에 en, ko. 복수형은 카탈로그 변형, 날짜는 FormatStyle. 채널 이름, 상태, 라벨처럼 사람이 지은 이름과 사람이 쓴 글은 그대로 둔다. CI가 빠진 번역을 막는다.',
    items: [
      {
        name: 'Home',
        note: '용어는 홈, 인박스, 내 이슈, 채널, 다이렉트 메시지, 팀. 팀과 채널 이름은 사람이 지은 것이라 그대로.',
        html: () => phone(homeKo()),
      },
      {
        name: 'Channel',
        note: '답글 4개처럼 숫자와 단위는 카탈로그 복수형. 봇 카드의 글은 봇이 보낸 그대로다.',
        html: () =>
          phone(
            ko(
              chat({
                sub: '멤버 12명',
                body: `<div class="day">오늘</div>
                  ${msg({ who: SAM, name: 'Sam Lee', time: '오전 10:02', text: '릴레이 새 주소로 옮겼어요. TestFlight에서 확인해 줄 사람?' })}
                  ${msg({ who: JIWOO, name: 'Jiwoo Park', time: '오전 10:04', text: '제가 볼게요. 0.1.0 깔았어요.' })}
                  ${msg({ cont: true, text: '푸시 1초 안에 와요 👌' })}
                  ${msg({
                    who: BOT,
                    name: 'Release bot',
                    time: '오전 10:05',
                    bot: true,
                    extra: `<div class="botcard"><div class="bt">push-relay 0.2.0을 운영에 배포할까요?</div><div class="fields"><div>환경<b>production</b></div><div>커밋<b>4a92b12</b></div><div>요청<b>Sam Lee</b></div><div>검사<b style="color:var(--success)">통과</b></div></div><div class="btnrow"><span class="btn primary">승인</span><span class="btn">취소</span></div></div>`,
                  })}
                  ${msg({
                    who: MINA,
                    name: 'Mina Kim',
                    time: '오전 10:11',
                    text: '잠금 화면에서 바로 답장도 돼요 🎉',
                    extra: `<div class="rxs"><span class="rx me">🎉 3</span><span class="rx">👍 2</span><span class="rx add">${I('smile-plus', 18)}</span></div><div class="thr">${stack([SAM, JIWOO], 20)}답글 4개<span class="sub">2분 전</span></div>`,
                  })}
                  <div class="typing"><span class="dots"><i></i><i></i><i></i></span>Sam Lee 님이 입력 중</div>`,
                comp: composer('#engineering에 메시지 보내기'),
              }),
              [['<span class="tag">BOT</span>', '<span class="tag">봇</span>']],
            ),
          ),
      },
    ],
  },
];

let nextNumber = 0;
document.getElementById('next').innerHTML = nextScreens
  .map(
    (group) =>
      `<section><h2 class="group-title">${group.group}</h2><p class="group-note">${group.note}</p><div class="group-grid">${group.items
        .map((item) => {
          nextNumber += 1;
          const html = item.html();
          return `<article><div class="card-head"><b>${String(nextNumber).padStart(2, '0')}</b><h3>${item.name}</h3></div><p class="card-note">${item.note}</p><div class="pair"><div class="t-light t-light-frame">${html}</div><div class="t-dark t-dark-frame">${html}</div></div></article>`;
        })
        .join('')}</div></section>`,
  )
  .join('');
