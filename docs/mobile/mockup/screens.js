const SAM = 'sam-lee';
const MINA = 'mina-kim';
const JIWOO = 'jiwoo-park';
const ALEX = 'alex-chen';
const ME = 'mino';
const BOT = 'release-bot';

function homeBody({ accessory = false } = {}) {
  return `${sb()}<div class="edge"></div>${tb({
    r: cap(I('square-pen', 22), av(ME, 30)),
  })}<div class="scroll">
    <div class="lt">Acme ${I('chevron-down', 22, '', 2.6)}</div>
    ${row('hexagon', 'Projects')}
    ${row('headphones', 'Calls', { tr: '<span class="live"><i class="dot"></i>Live</span>' })}
    ${gh('Favorites')}
    ${row(st('progress', 22), 'App badge doesn’t clear after reading on desktop', { node: true })}
    ${row('file-text', 'iOS release checklist')}
    ${gh('Channels')}
    ${row('hash', 'general', { r: true })}
    ${row('hash', 'engineering', { u: true, tr: cnt(2) })}
    ${row('hash', 'design', { u: true })}
    ${row('hash', 'launch', { r: true })}
    ${row('lock', 'leadership', { r: true })}
    ${gh('Direct messages')}
    ${row(av(SAM, 24, { on: true }), 'Sam Lee', { node: true, u: true, tr: cnt(1) })}
    ${row(av(MINA, 24), 'Mina Kim', { node: true, r: true })}
    ${row(av(BOT, 24, { sq: true }), 'Release bot', { node: true, r: true })}
    ${gh('Teams')}
    ${row(av('engineering', 24, { sq: true }), 'Engineering', { node: true })}
    ${row(av('design-team', 24, { sq: true }), 'Design', { node: true })}
  </div>${
    accessory
      ? `<div class="g acc"><div class="t"><span style="color:var(--success);display:grid"><i class="dot"></i></span>#engineering<span class="muted">12:04</span></div><span class="b">${I('mic', 22)}</span><span class="b red">${I('phone-off', 22)}</span></div>`
      : ''
  }${tabs('home')}`;
}

function channelBody({ withOwn = false, failed = false, bottom = null, composerHtml = null } = {}) {
  const own = failed
    ? msg({
        who: ME,
        name: 'Mino',
        time: '10:21',
        text: 'Can we ship the relay today?',
        extra: `<div class="fail">${I('circle-alert', 16, '', 2.2)}Not sent<span class="muted">· Tap to retry</span></div>`,
      })
    : withOwn
      ? msg({ who: ME, name: 'Mino', time: '10:20', text: 'I’ll ship the relay after lunch.' })
      : '';
  return `${sb()}<div class="edge"></div>${tb({
    l: back(),
    m: `${I('hash', 17, 'muted', 2.2)}engineering`,
    st: failed ? `${I('loader-circle', 12, '', 2.4)}Waiting for network…` : '12 members',
    r: cap(I('headphones', 22), I('ellipsis', 22)),
  })}<div class="msgs" style="bottom:${bottom ?? (failed ? 86 : 110)}px;top:0">
    <div class="day">Today</div>
    ${msg({ who: SAM, name: 'Sam Lee', time: '10:02', text: 'Push relay is up on staging. Can someone try it from TestFlight?' })}
    ${msg({ who: JIWOO, name: 'Jiwoo Park', time: '10:04', text: 'On it. Build 263541240 is installed.' })}
    ${msg({ cont: true, text: 'Pushes land in about a second 👌' })}
    ${msg({
      who: BOT,
      name: 'Release bot',
      time: '10:05',
      bot: true,
      extra: `<div class="botcard"><div class="bt">Deploy push-relay 0.2.0 to production?</div><div class="fields"><div>Environment<b>production</b></div><div>Commit<b>4a92b12</b></div><div>Requested by<b>Sam Lee</b></div><div>Checks<b style="color:var(--success)">Passed</b></div></div><div class="btnrow"><span class="btn primary">Approve</span><span class="btn">Cancel</span></div></div>`,
    })}
    ${msg({
      who: MINA,
      name: 'Mina Kim',
      time: '10:11',
      text: 'Quick reply from the lock screen works too 🎉',
      extra: `<div class="rxs"><span class="rx me">🎉 3</span><span class="rx">👍 2</span><span class="rx add">${I('smile-plus', 18)}</span></div><div class="thr">${stack([SAM, JIWOO], 20)}4 replies<span class="sub">2m ago</span></div>`,
    })}
    ${own}
    ${failed ? '' : `<div class="typing"><span class="dots"><i></i><i></i><i></i></span>Sam Lee is typing</div>`}
  </div>${composerHtml ?? composer('Message #engineering')}`;
}

function issueBody() {
  return `${sb()}<div class="edge"></div>${tb({ l: back(), r: cap(I('star', 22), I('ellipsis', 22)) })}<div class="scroll"><div class="obj">
    <div class="crumb">${av('engineering', 18, { sq: true })}Engineering<span class="faint">›</span>ENG-142</div>
    <div class="otitle">App badge doesn’t clear after reading on desktop</div>
    <div class="chips">
      <span class="chip">${st('progress', 18)}In Progress</span>
      <span class="chip">${pri(2)}High</span>
      <span class="chip">${av(JIWOO, 20)}Jiwoo Park</span>
      <span class="chip"><i class="ldot" style="background:oklch(0.62 0.19 25)"></i>bug</span>
      <span class="chip"><i class="ldot" style="background:oklch(0.6 0.15 255)"></i>ios</span>
      <span class="chip">${projectIcon(290, 18)}iOS app</span>
      <span class="chip">${I('refresh-cw', 16, 'muted', 2)}Cycle 12</span>
      <span class="chip due-soon">${I('calendar', 16, '', 2)}Dec 24</span>
    </div>
    <div class="prose">
      <p>When I read a channel on desktop, the badge on my iPhone keeps the old count until I open the app.</p>
      <ol><li>Get mentioned in #engineering</li><li>Read it on desktop</li><li>The iPhone badge still shows 1</li></ol>
      <p>The server should send a badge-only push when the inbox count changes.</p>
    </div>
    <div class="sec">Activity</div>
    <div class="actv">${av(SAM, 20)}<span><b>Sam Lee</b> created the issue · 2d</span></div>
    <div class="actv">${av(JIWOO, 20)}<span><b>Jiwoo Park</b> moved it to In Progress · 1h</span></div>
  </div>
  ${msg({ who: JIWOO, name: 'Jiwoo Park', time: '1h', text: `Repro’d. The relay drops background pushes that don’t set <span class="code">apns-priority: 5</span>.` })}
  </div>${composer('Leave a comment')}`;
}

function myIssuesBody() {
  const issue = (status, title, meta, priority, due = '', soon = false) =>
    `<div class="r2"><span class="ic">${st(status, 22)}</span><div class="main"><div class="t1">${title}</div><div class="t2">${meta}</div></div><div class="side">${pri(priority)}${due ? `<span class="${soon ? 'due-soon' : ''}">${due}</span>` : ''}</div></div>`;
  return `${sb()}<div class="edge"></div>${tb({ r: cap(I('list-filter', 22), I('plus', 24)) })}<div class="scroll">
    <div class="lt">My issues</div>
    <div class="seg"><span class="on">Assigned</span><span>Created</span></div>
    ${gh('In Progress', 2)}
    ${issue('progress', 'App badge doesn’t clear after reading on desktop', 'ENG-142 · iOS app', 2, 'Dec 24', true)}
    ${issue('review', 'Encrypt push payloads with the device key', 'ENG-139 · Push relay', 2)}
    ${gh('Todo', 3)}
    ${issue('todo', 'Badge count after reinstall', 'ENG-148 · iOS app', 3, 'Dec 27')}
    ${issue('todo', 'Share extension: send files to a DM', 'ENG-151 · iOS app', 4)}
    ${issue('todo', 'Index channels and issues in Spotlight', 'ENG-153 · iOS app', 0)}
    ${gh('Backlog', 2)}
    ${issue('backlog', 'Ring DM calls with VoIP push', 'ENG-160 · Calls', 4)}
  </div>${tabs('issues')}`;
}

const screens = [
  {
    group: 'Sign in',
    note: '서버 주소 한 칸으로 시작한다. 로그인은 시스템 인증 창이 서버 자신의 로그인 화면을 연다. 쿠키를 남기지 않는 창이라 확인 알림 없이 바로 열리고, 그 도메인에 저장된 비밀번호, 패스키, Google이 그대로 뜬다.',
    items: [
      {
        name: 'Server',
        note: '첫 화면. 키보드는 URL 종류라서 . / .com이 바로 있다. 초대 링크를 붙여 넣어도 된다.',
        html: () =>
          phone(`${sb()}<div class="center" style="top:118px">
            <div class="appicon">${appIcon}</div>
            <div style="font-size:28px;font-weight:700;margin-top:22px;letter-spacing:-0.2px">opencompany</div>
            <div class="muted" style="font-size:17px;line-height:23px;margin-top:6px">Enter your company’s server<br>or paste an invite link.</div>
            <div class="input" style="margin-top:28px">${I('globe', 20, 'muted')}<span>acme.example<span class="caret"></span></span></div>
            <div class="btn primary wide" style="margin-top:12px">Continue</div>
          </div>${kb({ type: 'url', sug: [] })}`),
      },
      {
        name: 'Server sign-in page',
        note: '서버의 웹 로그인 화면이 시트로 열린다. 키보드 위에 이 도메인의 저장된 비밀번호가 뜬다. 끝나면 opencompany://auth로 돌아와 토큰을 받는다.',
        html: () =>
          phone(`${sb()}<div class="dim"></div><div class="sheet" style="top:62px">
            <div class="sh"><span style="font-size:17px;font-weight:600;width:64px">Cancel</span><div class="t" style="font-size:15px;font-weight:500"><span style="display:inline-flex;gap:5px;align-items:center">${I('lock', 13, 'muted', 2.4)}acme.example</span></div><span style="width:64px"></span></div>
            <div class="web" style="padding:12px 24px 0">
              <div style="font-size:24px;font-weight:650">Sign in to Acme</div>
              <div class="muted" style="font-size:15px;margin-top:4px">Use your work account.</div>
              <div style="font-size:14px;font-weight:500;margin-top:20px">Email</div>
              <div class="input" style="height:44px;margin-top:6px;border-radius:12px;font-size:16px;box-shadow:inset 0 0 0 1.5px var(--info)"><span>mino@acme.example<span class="caret"></span></span></div>
              <div style="font-size:14px;font-weight:500;margin-top:12px">Password</div>
              <div class="input" style="height:44px;margin-top:6px;border-radius:12px"></div>
              <div class="btn primary" style="width:100%;height:44px;border-radius:12px;margin-top:16px">Continue</div>
              <div class="btn" style="width:100%;height:44px;border-radius:12px;margin-top:10px">${googleG}Continue with Google</div>
            </div>
          </div>${kb({ password: true })}`),
      },
    ],
  },
  {
    group: 'Home',
    note: '첫 탭. 웹 사이드바를 폰 목록으로 옮겼다. 폰에서는 대화가 먼저라 Channels와 Direct messages를 Teams보다 위에 둔다. 탭 막대는 아래로 스크롤하면 줄어든다.',
    items: [
      {
        name: 'Home',
        note: '제목이 워크스페이스 전환 메뉴다. 오른쪽 위는 새 메시지와 내 계정(Settings). 안 읽은 곳은 굵게, 멘션은 숫자로 보인다.',
        html: () => phone(homeBody()),
      },
      {
        name: 'Workspace menu',
        note: '시스템 메뉴. 워크스페이스 설정은 웹으로 열린다.',
        html: () =>
          phone(`${homeBody()}<div class="menu g gs" style="left:16px;top:160px">
            <div class="mi"><span class="ck">${I('check', 18, '', 2.4)}</span><span class="l">Acme</span>${av('acme', 24, { sq: true })}</div>
            <div class="mi"><span class="ck"></span><span class="l">Side project</span>${av('side-project', 24, { sq: true })}</div>
            <div class="gap"></div>
            <div class="mi"><span class="ck"></span><span class="l">Invite people</span>${I('user-plus', 20)}</div>
            <div class="mi"><span class="ck"></span><span class="l">Workspace settings</span>${I('arrow-up-right', 20)}</div>
          </div>`),
      },
      {
        name: 'Home during a call',
        note: '통화 중이면 탭 막대 위 액세서리(tabViewBottomAccessory)에 통화가 붙는다. 누르면 통화 화면, 오른쪽은 음소거와 나가기.',
        html: () => phone(homeBody({ accessory: true })),
      },
    ],
  },
  {
    group: 'Inbox, My issues, Search',
    note: '하루에 가장 자주 여는 곳이라 탭으로 둔다. 웹의 형제 보기(Unread·All, Assigned·Created)는 큰 제목 아래 세그먼트가 된다.',
    items: [
      {
        name: 'Inbox',
        note: '알림 이유(멘션, 답장, 댓글, 배정, 페이지 멘션)마다 같은 행 모양. 왼쪽으로 밀면 Done. 앱 배지는 안 읽은 수.',
        html: () =>
          phone(`${sb()}<div class="edge"></div>${tb({ r: cap(I('ellipsis', 22)) })}<div class="scroll">
            <div class="lt">Inbox</div>
            <div class="seg"><span class="on">Unread</span><span>All</span></div>
            ${gh('Today')}
            ${inboxRow({ who: SAM, what: '<b>Sam Lee</b> mentioned you in <b>#engineering</b>', time: '10:12', body: `${mention('Mino')} can you check the push relay logs? Staging drops background pushes.` })}
            <div class="swipe">${inboxRow({ who: JIWOO, what: '<b>Jiwoo Park</b> assigned you', time: '9:58', body: `<span class="chipline">${st('todo', 16)}<span class="muted">ENG-148</span> Badge count after reinstall</span>` })}<div class="act">${I('check', 22, '', 2.4)}Done</div></div>
            ${inboxRow({ who: MINA, what: '<b>Mina Kim</b> replied in <b>#design</b>', time: '9:40', body: 'Looks great on the 13-inch iPad 👀' })}
            ${gh('Yesterday')}
            ${inboxRow({ who: ALEX, what: '<b>Alex Chen</b> commented on <b>ENG-142</b>', time: 'Sun', body: 'Can we also clear it when the app was force-quit?', read: true })}
            ${inboxRow({ who: SAM, what: '<b>Sam Lee</b> mentioned you in <b>iOS release checklist</b>', time: 'Sun', body: `${mention('Mino')} owns the privacy labels.`, read: true })}
          </div>${tabs('inbox')}`),
      },
      {
        name: 'My issues',
        note: '상태별 묶음. 행은 상태, 제목, 식별자와 프로젝트, 오른쪽에 우선순위와 기한(가까우면 경고색).',
        html: () => phone(myIssuesBody()),
      },
      {
        name: 'Search',
        note: 'iOS 26 검색 탭. 검색칸이 아래로 오고 탭들은 왼쪽 동그라미로 접힌다. 결과는 이슈, 메시지, 페이지, 채널 순으로 묶는다.',
        html: () =>
          phone(`${sb()}<div class="edge"></div><div class="scroll">
            <div class="lt">Search</div>
            ${gh('Issues')}
            <div class="r2"><span class="ic">${st('review', 22)}</span><div class="main"><div class="t1 one">Encrypt <mark>push</mark> payloads with the device key</div><div class="t2">ENG-139 · Push relay</div></div></div>
            <div class="r2"><span class="ic">${st('todo', 22)}</span><div class="main"><div class="t1 one"><mark>Push</mark> relay rate limits per server</div><div class="t2">ENG-155 · Push relay</div></div></div>
            ${gh('Messages')}
            <div class="r2"><span class="ic">${av(SAM, 24)}</span><div class="main"><div class="t2" style="margin:0 0 2px">Sam Lee in #engineering · 10:02</div><div class="t1"><mark>Push</mark> relay is up on staging. Can someone try it from TestFlight?</div></div></div>
            <div class="r2"><span class="ic">${av(MINA, 24)}</span><div class="main"><div class="t2" style="margin:0 0 2px">Mina Kim in #engineering · Sat</div><div class="t1">Do we need a separate <mark>push</mark> key for the dev build?</div></div></div>
            ${gh('Pages')}
            ${row('file-text', '<mark>Push</mark> relay runbook', { tr: '<span class="muted">Engineering</span>' })}
          </div>${tabs('search', { search: true })}`),
      },
    ],
  },
  {
    group: 'Conversation',
    note: '타임라인은 UICollectionView, 작성기는 UITextView다. 지난 메시지를 위로 붙여도 자리가 흔들리지 않고, 키보드를 끌어 내릴 수 있다. 대화에서는 탭 막대를 숨긴다.',
    items: [
      {
        name: 'Channel',
        note: '웹과 같은 평평한 메시지 줄(말풍선 없음). 봇 UI 카드는 네이티브 부품. 반응과 스레드는 누를 수 있는 것이라 칠한다.',
        html: () => phone(channelBody()),
      },
      {
        name: 'Mention',
        note: '@를 치면 작성기 위에 사람 목록. 고르면 글 안의 토큰이 되고 보낼 때 <@uuid>로 바뀐다.',
        html: () =>
          phone(`${channelBody({ bottom: 500, composerHtml: '' })}
            <div class="g gs popl" style="left:16px;right:16px;bottom:396px;z-index:66">
              <div class="row">${av(SAM, 28, { on: true })}<span class="lbl"><b style="font-weight:600">Sa</b>m Lee</span><span class="tr">sam</span></div>
              <div class="row">${av('sandra-ito', 28)}<span class="lbl"><b style="font-weight:600">Sa</b>ndra Ito</span><span class="tr">sandra</span></div>
            </div>
            ${composer('', { value: 'Thanks @sa', keyboard: true, send: true })}${kb({ sug: ['sa', 'same', 'said'] })}`),
      },
      {
        name: 'Message menu',
        note: '길게 누르면 메시지가 떠오르고 위에 반응 줄, 아래에 메뉴. 내 메시지에만 Edit과 Delete가 있다.',
        html: () =>
          phone(`<div class="blurbase" style="position:absolute;inset:0">${channelBody({ withOwn: true }).replace(sb(), '')}</div><div class="dim"></div>${sb()}
            <div class="g gs" style="position:absolute;left:16px;top:262px;height:52px;border-radius:26px;display:flex;align-items:center;gap:2px;padding:0 8px;z-index:90;font-size:28px">${['👍', '❤️', '😂', '🎉', '👀', '🙏'].map((e) => `<span style="width:44px;text-align:center">${e}</span>`).join('')}<span style="width:40px;display:grid;place-items:center" class="muted">${I('smile-plus', 24)}</span></div>
            <div style="position:absolute;left:16px;right:16px;top:324px;z-index:90;background:var(--popover);border-radius:22px;padding:4px 0 10px">${msg({ who: ME, name: 'Mino', time: '10:20', text: 'I’ll ship the relay after lunch.' })}</div>
            <div class="menu g gs" style="left:16px;top:432px">
              <div class="mi"><span class="l">Reply in thread</span>${I('message-square', 20)}</div>
              <div class="mi"><span class="l">Copy text</span>${I('copy', 20)}</div>
              <div class="mi"><span class="l">Copy link</span>${I('link', 20)}</div>
              <div class="mi"><span class="l">Mark unread</span>${I('mail', 20)}</div>
              <div class="gap"></div>
              <div class="mi"><span class="l">Edit</span>${I('pencil', 20)}</div>
              <div class="mi red"><span class="l">Delete</span>${I('trash-2', 20)}</div>
            </div>`),
      },
      {
        name: 'Thread',
        note: '스레드는 다음 화면으로 넘어간다(iPad에서는 inspector). 원래 메시지가 맨 위에 있다.',
        html: () =>
          phone(`${sb()}<div class="edge"></div>${tb({ l: back(), m: 'Thread', st: '#engineering', r: cap(I('bell', 22)) })}<div class="msgs top" style="bottom:86px">
            ${msg({ who: MINA, name: 'Mina Kim', time: '10:11', text: 'Quick reply from the lock screen works too 🎉', extra: `<div class="rxs"><span class="rx me">🎉 3</span><span class="rx">👍 2</span></div>` })}
            ${gh('4 replies')}
            ${msg({ who: SAM, name: 'Sam Lee', time: '10:12', text: 'Same here, even with the phone locked.' })}
            ${msg({ who: JIWOO, name: 'Jiwoo Park', time: '10:14', text: 'Does it work when the app was force-quit?' })}
            ${msg({ who: MINA, name: 'Mina Kim', time: '10:15', text: 'Yes. The notification extension decrypts it, so the app doesn’t need to run.' })}
            ${msg({ who: ALEX, name: 'Alex Chen', time: '10:19', text: `Nice. Closing <span class="chipline" style="vertical-align:-3px">${st('review', 16)}ENG-139</span> then.` })}
          </div>${composer('Reply')}`),
      },
    ],
  },
  {
    group: 'Issues',
    note: '객체 화면. 폰에서는 속성을 제목 아래 칩으로 모아 한눈에 보이게 하고, 값을 누르면 시스템 메뉴가 열린다. iPad에서는 같은 속성이 inspector의 행 목록이 된다.',
    items: [
      {
        name: 'Issue',
        note: '설명은 swift-markdown으로 네이티브 렌더링. 댓글은 대화와 같은 부품이고, 아래 작성기에서 바로 단다.',
        html: () => phone(issueBody()),
      },
      {
        name: 'Status menu',
        note: '시스템 메뉴. 상태 아이콘과 색은 워크스페이스 설정을 따른다.',
        html: () =>
          phone(`${issueBody()}<div class="menu g gs" style="left:16px;top:262px">
            ${['backlog', 'todo', 'progress', 'review', 'done', 'canceled']
              .map(
                (key) =>
                  `<div class="mi"><span class="ck">${key === 'progress' ? I('check', 18, '', 2.4) : ''}</span>${st(key, 20)}<span class="l">${statuses[key][2]}</span></div>`,
              )
              .join('')}
          </div>`),
      },
      {
        name: 'New issue',
        note: '시트. 제목부터 쓰고 속성은 키보드 위 칩 줄에서 고른다. 오른쪽 위 확인 버튼이 만든다.',
        html: () =>
          phone(`<div style="position:absolute;inset:0">${myIssuesBody()}</div><div class="dim"></div><div class="sheet" style="top:62px">
            <div class="grab"></div>
            <div class="sh">${close()}<div class="t">New issue</div>${done('arrow-up')}</div>
            <div style="padding:4px 16px 0">
              <span class="chip">${av('engineering', 20, { sq: true })}Engineering${I('chevron-down', 16, 'muted', 2.2)}</span>
              <div class="otitle" style="margin-top:18px">Badge count after reinstall<span class="caret" style="height:28px;vertical-align:-5px"></span></div>
              <div class="faint" style="font-size:17px;margin-top:10px">Add description…</div>
            </div>
            <div style="position:absolute;left:0;right:0;bottom:346px;display:flex;gap:8px;padding:0 16px;overflow:hidden">
              <span class="chip">${st('todo', 18)}Todo</span>
              <span class="chip ph">${pri(0)}Priority</span>
              <span class="chip ph">${I('circle-user-round', 18, '', 2)}Assignee</span>
              <span class="chip ph">${I('tag', 18, '', 2)}Labels</span>
              <span class="chip ph">${I('hexagon', 18, '', 2)}Project</span>
            </div>
          </div>${kb({ sug: ['reinstall', 'reinstalls', 'reinstalled'] })}`),
      },
      {
        name: 'Team issues',
        note: 'Home의 팀에서 들어온다. 웹의 Issues·Cycles가 세그먼트. 다른 사람 이슈라 오른쪽에 담당자가 보인다.',
        html: () => {
          const issue = (status, title, meta, priority, who) =>
            `<div class="r2"><span class="ic">${st(status, 22)}</span><div class="main"><div class="t1">${title}</div><div class="t2">${meta}</div></div><div class="side" style="flex-direction:row;gap:8px;align-items:center">${pri(priority)}${who ? av(who, 22) : `<span class="faint">${I('circle-user-round', 22)}</span>`}</div></div>`;
          return phone(`${sb()}<div class="edge"></div>${tb({ l: back(), r: cap(I('list-filter', 22), I('plus', 24)) })}<div class="scroll">
            <div class="lt">${av('engineering', 30, { sq: true })}Engineering</div>
            <div class="seg"><span class="on">Issues</span><span>Cycles</span></div>
            ${gh('In Progress', 3)}
            ${issue('progress', 'App badge doesn’t clear after reading on desktop', 'ENG-142 · iOS app', 2, JIWOO)}
            ${issue('progress', 'Hocuspocus accepts bearer tokens', 'ENG-144 · iOS app', 3, SAM)}
            ${issue('review', 'Encrypt push payloads with the device key', 'ENG-139 · Push relay', 2, MINA)}
            ${gh('Todo', 5)}
            ${issue('todo', 'Badge count after reinstall', 'ENG-148 · iOS app', 3, ME)}
            ${issue('todo', 'OpenAPI spec snapshot check in CI', 'ENG-150 · iOS app', 1, '')}
            ${issue('todo', 'Share extension: send files to a DM', 'ENG-151 · iOS app', 4, ME)}
            ${issue('todo', 'Index channels and issues in Spotlight', 'ENG-153 · iOS app', 0, ME)}
            ${issue('todo', 'My issues widget', 'ENG-156 · iOS app', 4, '')}
          </div>${tabs('home')}`);
        },
      },
    ],
  },
  {
    group: 'Pages and projects',
    note: '페이지 본문만 WKWebView 안의 웹 편집기(TipTap + Yjs)다. 머리줄, 제목, 키보드 위 막대는 네이티브라 바깥은 다른 화면과 똑같이 움직인다.',
    items: [
      {
        name: 'Page',
        note: '같이 고치는 사람의 커서가 이름과 함께 보인다. 키보드 위 막대: 글자 모양, 할 일, 목록, 번호, 멘션, 이미지, 키보드 내리기.',
        html: () =>
          phone(`${sb()}<div class="edge"></div>${tb({ l: back(), r: cap(stack([SAM, MINA], 26), I('ellipsis', 22)) })}<div class="scroll"><div class="obj">
            <div class="ptitle">iOS release checklist</div>
            <div class="prose" style="margin-top:12px"><p>Everything that has to be true before we send 0.1 to App Store review.</p></div>
            <div class="h2">Before upload</div>
            <div class="todo done"><span class="cb on">${I('check', 15, '', 3)}</span><span class="tt">TestFlight build 0.1.0 (263541240)</span></div>
            <div class="todo done"><span class="cb on">${I('check', 15, '', 3)}</span><span class="tt">Push relay running in production</span></div>
            <div class="todo"><span class="cb"></span><span class="tt">Screenshots for iPhone<span class="cursor" style="background:oklch(0.62 0.14 ${hueOf(SAM)})"><span class="flag" style="background:oklch(0.58 0.14 ${hueOf(SAM)})">Sam Lee</span></span> 6.9″ and iPad 13″</span></div>
            <div class="todo"><span class="cb"></span><span class="tt">Privacy labels<span class="caret"></span></span></div>
          </div></div>
          <div class="fmt g">${['type', 'list-checks', 'list', 'list-ordered', 'at-sign', 'image-plus'].map((icon) => `<span>${I(icon, 22)}</span>`).join('')}<span>${I('chevron-down', 24, '', 2)}</span></div>${kb({ sug: ['labels', 'label', 'labeled'] })}`),
      },
      {
        name: 'Projects',
        note: '상태별 묶음. 오른쪽 고리는 진행률. 프로젝트 색은 사람이 고른 색이라 그대로 쓴다.',
        html: () => {
          const project = (hue, name, meta, percent) =>
            `<div class="r2" style="align-items:center"><span class="ic">${projectIcon(hue, 22)}</span><div class="main"><div class="t1 one">${name}</div><div class="t2">${meta}</div></div><div class="side" style="flex-direction:row;align-items:center;gap:6px;padding:0">${percent}%${ring(percent)}</div></div>`;
          return phone(`${sb()}<div class="edge"></div>${tb({ l: back(), r: cap(I('list-filter', 22), I('plus', 24)) })}<div class="scroll">
            <div class="lt">Projects</div>
            ${gh('In progress', 2)}
            ${project(290, 'iOS app', 'Jiwoo Park · Jan 15', 62)}
            ${project(160, 'Push relay', 'Sam Lee · Dec 22', 85)}
            ${gh('Planned', 1)}
            ${project(60, 'Android app', 'No lead · Q2', 0)}
            ${gh('Completed', 2)}
            ${project(220, 'Docs site', 'Mina Kim · Dec 14', 100)}
            ${project(25, 'Desktop app 0.9', 'Sam Lee · Dec 9', 100)}
          </div>${tabs('home')}`);
        },
      },
      {
        name: 'Project',
        note: '이슈와 같은 객체 모양. 진행 막대 아래 이 프로젝트의 이슈를 상태별로 보여 준다.',
        html: () =>
          phone(`${sb()}<div class="edge"></div>${tb({ l: back(), r: cap(I('star', 22), I('ellipsis', 22)) })}<div class="scroll"><div class="obj">
            ${projectIcon(290, 30)}
            <div class="ptitle" style="margin-top:12px">iOS app</div>
            <div class="chips">
              <span class="chip">${st('progress', 18)}In progress</span>
              <span class="chip">${av(JIWOO, 20)}Jiwoo Park</span>
              <span class="chip">${I('calendar', 16, 'muted', 2)}Jan 15</span>
              <span class="chip">${av('engineering', 18, { sq: true })}Engineering</span>
            </div>
            <div class="progress"><i style="width:62%"></i></div>
            <div class="muted" style="font-size:13px;margin-top:8px">18 of 29 issues done · 62%</div>
            <div class="prose" style="margin-top:18px"><p>A native iPhone and iPad app. Push goes through the relay, pages open in the shared editor.</p></div>
          </div>
          ${gh('In Progress', 2)}
          <div class="r2"><span class="ic">${st('progress', 22)}</span><div class="main"><div class="t1 one">App badge doesn’t clear after reading on desktop</div><div class="t2">ENG-142</div></div><div class="side">${av(JIWOO, 22)}</div></div>
          <div class="r2"><span class="ic">${st('progress', 22)}</span><div class="main"><div class="t1 one">Hocuspocus accepts bearer tokens</div><div class="t2">ENG-144</div></div><div class="side">${av(SAM, 22)}</div></div>
          ${gh('Todo', 9)}
          <div class="r2"><span class="ic">${st('todo', 22)}</span><div class="main"><div class="t1 one">Badge count after reinstall</div><div class="t2">ENG-148</div></div><div class="side">${av(ME, 22)}</div></div>
          <div class="r2"><span class="ic">${st('todo', 22)}</span><div class="main"><div class="t1 one">Share extension: send files to a DM</div><div class="t2">ENG-151</div></div><div class="side">${av(ME, 22)}</div></div>
          <div class="r2"><span class="ic">${st('todo', 22)}</span><div class="main"><div class="t1 one">Index channels and issues in Spotlight</div><div class="t2">ENG-153</div></div><div class="side"><span class="faint">${I('circle-user-round', 22)}</span></div></div>
          </div>${tabs('home')}`),
      },
    ],
  },
  {
    group: 'Calls',
    note: 'LiveKit Swift SDK. 들어가면 CallKit에 진행 중 통화로 알려서 잠금 화면 조작, AirPods 음소거, 전화가 왔을 때 처리를 시스템이 맡는다. 통화 화면은 항상 어둡다.',
    items: [
      {
        name: 'Calls',
        note: '지금 하는 통화가 맨 위에 Join과 함께. 웹과 같이 참여 버튼만 초록(success)이다.',
        html: () =>
          phone(`${sb()}<div class="edge"></div>${tb({ l: back(), r: cap(I('link', 22)) })}<div class="scroll">
            <div class="lt">Calls</div>
            ${gh('Live now')}
            <div class="r2" style="align-items:center"><span class="ic" style="width:36px;height:36px;border-radius:18px;display:grid;place-items:center;background:color-mix(in oklch,var(--success) 16%,transparent);color:var(--success)">${I('headphones', 20, '', 2)}</span><div class="main"><div class="t1 one" style="font-weight:600">#engineering</div><div class="t2">${stack([SAM, MINA, JIWOO], 16)}Sam, Mina, Jiwoo · 12 min</div></div><span class="btn success" style="height:36px;padding:0 16px">Join</span></div>
            ${gh('Earlier')}
            ${callRow('#design', 'Design review · Yesterday · 45 min')}
            ${callRow('Sam Lee', 'Mon · 12 min', SAM)}
            ${callRow('#general', 'All hands · Dec 12 · 1 h 4 min')}
            ${callRow('Customer call', 'Call link · Dec 10 · 32 min', '', 'link')}
          </div>${tabs('home')}`),
      },
      {
        name: 'In a call',
        note: '말하는 사람 칸에 초록 테두리. 내 화면은 오른쪽 아래에 작게, 끌어서 옮긴다. 영상은 앱을 나가도 PiP로 이어진다.',
        html: () =>
          `<div class="t-dark" style="display:contents">${phone(
            `${sb({ white: true })}${tb({
              l: `<span class="g gb">${I('chevron-down', 24, '', 2.2)}</span>`,
              m: '#engineering',
              st: '12:04 · 4 people',
              r: `<span class="g gb">${I('user-plus', 22)}</span>`,
            })}<div class="tiles">
            <div class="tile" style="background:radial-gradient(80% 70% at 40% 35%, oklch(0.55 0.05 60), transparent 70%), radial-gradient(60% 60% at 70% 80%, oklch(0.35 0.04 250), transparent 70%), oklch(0.25 0.02 70)"><span class="nm">Sam Lee</span></div>
            <div class="tile speak">${av(MINA, 84)}<span class="nm">Mina Kim</span></div>
            <div class="tile">${av(JIWOO, 84)}<span class="nm">${I('mic-off', 13, '', 2.4)}Jiwoo Park</span></div>
            <div class="tile">${av(ALEX, 84)}<span class="nm">Alex Chen</span></div>
          </div>
          <div class="selfv" style="background:radial-gradient(70% 60% at 50% 40%, oklch(0.6 0.05 40), transparent 70%), oklch(0.3 0.02 60)"></div>
          <div class="ctrls g"><span>${I('mic', 26)}</span><span class="off">${I('video-off', 26)}</span><span>${I('volume-2', 26)}</span><span class="red">${I('phone-off', 26)}</span></div>`,
            { cls: 'call' },
          )}</div>`,
      },
    ],
  },
  {
    group: 'Outside the app',
    note: '푸시는 서버가 기기 키로 암호화해 minocorp 중계로 보내고, 알림 확장(NSE)이 풀어서 보여 준다. 그 메시지를 저장소에 미리 넣어 두니 눌러 들어가면 이미 있다.',
    items: [
      {
        name: 'Lock screen',
        note: '제목은 어디서 왔는지(채널, 이슈), 본문은 누가 무엇을. 같은 채널 알림은 한 묶음으로 쌓인다.',
        html: () =>
          phone(
            `${sb({ white: true })}<div class="clock"><div class="d">Monday, December 21</div><div class="t">9:41</div></div>
            <div class="noti g gs" style="top:532px;height:89px;transform:translateY(12px) scale(0.93);opacity:0.85;z-index:3"></div>
            <div class="noti g gs" style="top:532px;height:89px"><div class="ai appicon" style="width:38px;height:38px;border-radius:9px;box-shadow:none">${appIcon}</div><div class="main"><div class="hd"><span>#engineering</span><span class="tm">now</span></div><div class="tx"><b>Sam Lee:</b> @Mino can you check the push relay logs?</div></div></div>
            <div class="noti g gs" style="top:644px"><div class="ai appicon" style="width:38px;height:38px;border-radius:9px;box-shadow:none">${appIcon}</div><div class="main"><div class="hd"><span>ENG-148</span><span class="tm">9m ago</span></div><div class="tx"><b>Jiwoo Park</b> assigned you: Badge count after reinstall</div></div></div>
            <div class="lockbtn" style="left:46px">${I('flashlight', 22)}</div><div class="lockbtn" style="right:46px">${I('camera', 22)}</div>`,
            { cls: 'lock' },
          ),
      },
      {
        name: 'Quick reply',
        note: '알림을 길게 눌러 바로 답한다. 앱이 뒤에서 깨어 outbox에 넣고 멱등 키로 보낸다.',
        html: () =>
          phone(`<div style="position:absolute;inset:0;filter:blur(18px)" class="lock"></div><div class="dim"></div>${sb({ white: true })}
            <div class="g gs" style="position:absolute;left:12px;right:12px;top:150px;border-radius:30px;padding:16px;z-index:80">
              <div style="display:flex;gap:10px;align-items:center"><div class="appicon" style="width:28px;height:28px;border-radius:7px;box-shadow:none">${appIcon}</div><span style="font-size:15px;font-weight:600;flex:1">#engineering</span><span class="muted" style="font-size:13px">now</span></div>
              <div style="display:flex;gap:10px;margin-top:14px">${av(SAM, 36)}<div><div style="font-size:15px;font-weight:600">Sam Lee</div><div style="font-size:17px;line-height:23px;margin-top:1px">@Mino can you check the push relay logs? Staging drops background pushes.</div></div></div>
            </div>
            <div class="menu g gs" style="left:12px;top:332px;width:220px"><div class="mi"><span class="l">Mark as read</span>${I('mail-open', 20)}</div></div>
            ${composer('', { value: 'Looking now', keyboard: true, send: true })
              .replace('<span class="g gb">' + I('plus', 24, '', 2) + '</span>', '')
              .replace(
                'class="comp" style="',
                'class="comp" style="z-index:95;',
              )}${kb({ type: 'send', sug: ['now', 'into', 'at'] })}`),
      },
      {
        name: 'Share',
        note: '다른 앱의 공유 창에서 채널이나 DM으로. 공유 확장도 같은 저장소를 읽어 최근 대화가 바로 뜬다.',
        html: () =>
          phone(`<div style="position:absolute;inset:0;background:radial-gradient(70% 50% at 50% 30%, oklch(0.75 0.1 200), transparent 70%), linear-gradient(oklch(0.55 0.1 230), oklch(0.4 0.08 160))"></div><div class="dim"></div>${sb({ white: true })}<div class="sheet" style="top:110px">
            <div class="grab"></div>
            <div class="sh">${close()}<div class="t">Send to</div>${done('arrow-up')}</div>
            <div style="display:flex;gap:12px;padding:4px 16px 0;align-items:flex-start">
              <div style="width:68px;height:68px;border-radius:14px;flex:none;background:radial-gradient(70% 50% at 50% 30%, oklch(0.75 0.1 200), transparent 70%), linear-gradient(oklch(0.55 0.1 230), oklch(0.4 0.08 160))"></div>
              <div class="faint" style="font-size:17px;padding-top:4px">Add a message…</div>
            </div>
            <div class="input" style="margin:18px 16px 0;width:auto;height:44px;border-radius:22px">${I('search', 18, 'muted', 2)}<span class="faint">Channels and people</span></div>
            ${gh('Recent')}
            ${shareRow(I('hash', 22), 'engineering', true)}
            ${shareRow(I('hash', 22), 'design')}
            ${shareRow(av(SAM, 28, { on: true }), 'Sam Lee')}
            ${shareRow(av(MINA, 28), 'Mina Kim')}
            ${shareRow(I('hash', 22), 'launch')}
          </div>`),
      },
    ],
  },
  {
    group: 'Settings and states',
    note: '폰의 설정은 내 것만. 멤버, 봇, API 키, 보안, 워크스페이스 설정은 웹으로 보낸다. 로딩 표시는 없다(저장소에서 바로 뜬다).',
    items: [
      {
        name: 'Settings',
        note: 'Home의 내 아바타에서 시트로. 서버 버전이 보이고, 관리 화면은 웹으로 여는 한 줄.',
        html: () =>
          phone(`<div style="position:absolute;inset:0">${homeBody()}</div><div class="dim"></div><div class="sheet" style="top:62px">
            <div class="grab"></div>
            <div class="sh"><span class="spacer"></span><div class="t">Settings</div>${done()}</div>
            <div style="display:flex;gap:14px;align-items:center;padding:6px 16px 4px">${av(ME, 60, { on: true })}<div><div style="font-size:22px;font-weight:650">Mino</div><div class="muted" style="font-size:15px">mino@acme.example</div></div></div>
            ${gh('Account')}
            ${row('circle-user-round', 'Profile', { tr: chev() })}
            ${row('bell', 'Notifications', { tr: chev() })}
            ${row('sun-moon', 'Appearance', { tr: `System${chev()}` })}
            ${gh('Workspace')}
            ${row(av('acme', 24, { sq: true }), 'Acme', { node: true, tr: `Switch${chev()}` })}
            ${row('user-plus', 'Invite people', { tr: chev() })}
            ${row('arrow-up-right', 'Members, bots and API keys', { tr: '<span class="muted">Web</span>' })}
            ${gh('Server')}
            ${row('globe', 'acme.example', { tr: '0.10.0' })}
            <div class="row" style="margin-top:14px;color:var(--destructive)"><span class="ic" style="color:inherit">${I('log-out', 22)}</span><span class="lbl">Sign out</span></div>
          </div>`),
      },
      {
        name: 'All caught up',
        note: '빈 화면은 아이콘, 한 줄 제목, 한 줄 설명. 버튼은 넣지 않는다.',
        html: () =>
          phone(`${sb()}${tb({ r: cap(I('ellipsis', 22)) })}<div class="scroll">
            <div class="lt">Inbox</div>
            <div class="seg"><span class="on">Unread</span><span>All</span></div>
          </div><div class="center" style="top:360px"><span class="faint">${I('inbox', 44, '', 1.6)}</span><div style="font-size:20px;font-weight:650;margin-top:14px">You’re all caught up</div><div class="muted" style="font-size:15px;line-height:20px;margin-top:4px">Mentions, replies and assignments land here.</div></div>${tabs('inbox', { badge: 0 })}`),
      },
      {
        name: 'Offline and not sent',
        note: '연결이 끊기면 제목 아래에 한 줄. 화면은 저장소에서 그대로 보인다. 못 보낸 메시지는 그 자리에서 다시 보낸다.',
        html: () => phone(channelBody({ failed: true })),
      },
      {
        name: 'Server too old',
        note: '서버 버전이 최소보다 낮을 때만. 무엇을 누구에게 부탁하면 되는지 한 번에 말한다.',
        html: () =>
          phone(`${sb()}<div class="center" style="top:250px">
            <span style="color:var(--warning)">${I('circle-alert', 48, '', 1.6)}</span>
            <div style="font-size:24px;font-weight:650;margin-top:18px">acme.example needs an update</div>
            <div class="muted" style="font-size:17px;line-height:24px;margin-top:10px">It runs opencompany 0.8.0. This app works with 0.10 and later. Ask whoever runs your server to update it.</div>
          </div><div class="center" style="bottom:60px"><div class="btn wide">Use another server</div><div style="font-size:17px;font-weight:600;margin-top:18px" class="muted">Sign out</div></div>`),
      },
    ],
  },
  {
    group: 'iPad',
    note: '같은 코드가 적응형으로 바뀐다. 탭은 웹과 같은 순서의 사이드바(sidebarAdaptable), 스레드와 속성은 오른쪽 inspector. 하드웨어 키보드에서는 웹과 같은 단축키.',
    pad: true,
    items: [
      {
        name: 'Conversation with thread',
        note: '사이드바, 대화, 스레드 세 칸.',
        pad: true,
        html: () => pad(padConversation()),
      },
      {
        name: 'Issue with properties',
        note: '본문은 읽기 폭으로 가운데, 속성은 웹 PropertiesPanel과 같은 행 목록.',
        pad: true,
        html: () => pad(padIssue()),
      },
    ],
  },
];

function inboxRow({ who, what, time, body, read = false }) {
  return `<div class="ib${read ? ' read' : ''}">${read ? '' : '<i class="ud"></i>'}${av(who, 36)}<div class="main"><div class="h"><span class="w">${what}</span><span class="tm">${time}</span></div><div class="body">${body}</div></div></div>`;
}

function callRow(name, meta, who = '', icon = 'headphones') {
  return `<div class="r2" style="align-items:center"><span class="ic" style="width:36px;height:36px;border-radius:18px;display:grid;place-items:center;${who ? '' : 'background:var(--field);color:var(--muted-fg)'}">${who ? av(who, 36) : I(icon, 20, '', 2)}</span><div class="main"><div class="t1 one">${name}</div><div class="t2">${meta}</div></div></div>`;
}

function shareRow(icon, label, selected = false) {
  return `<div class="row"><span class="ic">${icon.startsWith('<svg') ? `<span class="muted" style="display:grid">${icon}</span>` : icon}</span><span class="lbl">${label}</span><span class="tr">${
    selected
      ? `<span style="width:24px;height:24px;border-radius:12px;background:var(--primary);color:var(--primary-fg);display:grid;place-items:center">${I('check', 15, '', 3)}</span>`
      : `<span style="width:24px;height:24px;border-radius:12px;box-shadow:inset 0 0 0 1.5px var(--faint-fg)"></span>`
  }</span></div>`;
}

const googleG = `<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;

function padSidebar(active) {
  const item = (key, icon, label, opts = {}) => {
    const html = row(icon, label, opts);
    return key === active ? html.replace('class="row', 'class="row sel') : html;
  };
  return `<div class="padside g gs">
    <div class="shead">${av('acme', 26, { sq: true })}<span style="flex:1">Acme</span>${I('chevron-down', 18, 'muted', 2.2)}<span style="width:8px"></span>${I('square-pen', 22)}</div>
    ${item('inbox', 'inbox', 'Inbox', { tr: '<span class="muted">3</span>' })}
    ${item('issues', 'circle-user-round', 'My issues')}
    ${item('search', 'search', 'Search')}
    ${item('projects', 'hexagon', 'Projects')}
    ${item('calls', 'headphones', 'Calls', { tr: '<span class="live"><i class="dot"></i>Live</span>' })}
    ${gh('Favorites')}
    ${item('fav-issue', st('progress', 20), 'App badge doesn’t clear…', { node: true })}
    ${gh('Teams')}
    ${item('eng', av('engineering', 22, { sq: true }), 'Engineering', { node: true })}
    ${item('des', av('design-team', 22, { sq: true }), 'Design', { node: true })}
    ${gh('Pages')}
    ${item('page', 'file-text', 'iOS release checklist')}
    ${gh('Channels')}
    ${item('general', 'hash', 'general', { r: true })}
    ${item('engineering', 'hash', 'engineering', { u: true })}
    ${item('design', 'hash', 'design', { u: true })}
    ${gh('Direct messages')}
    ${item('sam', av(SAM, 22, { on: true }), 'Sam Lee', { node: true, u: true, tr: cnt(1) })}
    ${item('mina', av(MINA, 22), 'Mina Kim', { node: true, r: true })}
  </div>`;
}

function padConversation() {
  return `${padSb()}${padSidebar('engineering')}
  <div class="pane" style="left:340px;right:380px">
    ${tb({ m: `${I('hash', 17, 'muted', 2.2)}engineering`, st: '12 members', r: cap(I('headphones', 22), I('panel-right', 22)) })}
    <div class="msgs" style="bottom:96px">
      <div class="day">Today</div>
      ${msg({ who: SAM, name: 'Sam Lee', time: '10:02', text: 'Push relay is up on staging. Can someone try it from TestFlight?' })}
      ${msg({ who: JIWOO, name: 'Jiwoo Park', time: '10:04', text: 'On it. Build 263541240 is installed.' })}
      ${msg({ cont: true, text: 'Pushes land in about a second 👌' })}
      ${msg({
        who: BOT,
        name: 'Release bot',
        time: '10:05',
        bot: true,
        extra: `<div class="botcard" style="max-width:460px"><div class="bt">Deploy push-relay 0.2.0 to production?</div><div class="fields"><div>Environment<b>production</b></div><div>Commit<b>4a92b12</b></div><div>Requested by<b>Sam Lee</b></div><div>Checks<b style="color:var(--success)">Passed</b></div></div><div class="btnrow"><span class="btn primary">Approve</span><span class="btn">Cancel</span></div></div>`,
      })}
      ${msg({ who: MINA, name: 'Mina Kim', time: '10:11', text: 'Quick reply from the lock screen works too 🎉', extra: `<div class="rxs"><span class="rx me">🎉 3</span><span class="rx">👍 2</span></div><div class="thr">${stack([SAM, JIWOO], 20)}4 replies<span class="sub">2m ago</span></div>` })}
    </div>
    <div class="comp" style="padding-bottom:30px"><span class="g gb">${I('plus', 24, '', 2)}</span><div class="g field"><span style="flex:1">Message #engineering</span></div></div>
  </div>
  <div class="insp">
    ${tb({ m: 'Thread', st: '#engineering', r: `<span class="g gb">${I('x', 20, '', 2.2)}</span>` }).replace('class="tb"', 'class="tb" style="top:30px"')}
    <div class="msgs top" style="bottom:96px;padding-top:96px">
      ${msg({ who: MINA, name: 'Mina Kim', time: '10:11', text: 'Quick reply from the lock screen works too 🎉' })}
      ${gh('4 replies')}
      ${msg({ who: SAM, name: 'Sam Lee', time: '10:12', text: 'Same here, even with the phone locked.' })}
      ${msg({ who: JIWOO, name: 'Jiwoo Park', time: '10:14', text: 'Does it work when the app was force-quit?' })}
      ${msg({ who: MINA, name: 'Mina Kim', time: '10:15', text: 'Yes. The notification extension decrypts it, so the app doesn’t need to run.' })}
    </div>
    <div class="comp" style="padding-bottom:30px"><div class="g field"><span style="flex:1">Reply</span></div></div>
  </div>`;
}

function padIssue() {
  const prop = (label, value) =>
    `<div class="prow"><span class="k">${label}</span><span class="v">${value}</span></div>`;
  return `${padSb()}${padSidebar('issues')}
  <div class="pane" style="left:340px;right:380px">
    ${tb({ l: back(), r: cap(I('star', 22), I('ellipsis', 22), I('panel-right', 22)) })}
    <div style="position:absolute;top:110px;left:0;right:0"><div class="obj" style="max-width:680px;margin:0 auto;padding:0 32px">
      <div class="crumb">${av('engineering', 18, { sq: true })}Engineering<span class="faint">›</span>ENG-142</div>
      <div class="otitle" style="font-size:28px;line-height:34px">App badge doesn’t clear after reading on desktop</div>
      <div class="prose">
        <p>When I read a channel on desktop, the badge on my iPhone keeps the old count until I open the app.</p>
        <ol><li>Get mentioned in #engineering</li><li>Read it on desktop</li><li>The iPhone badge still shows 1</li></ol>
        <p>The server should send a badge-only push when the inbox count changes.</p>
      </div>
      <div class="sec">Activity</div>
      <div class="actv">${av(SAM, 20)}<span><b>Sam Lee</b> created the issue · 2d</span></div>
      <div class="actv">${av(JIWOO, 20)}<span><b>Jiwoo Park</b> moved it to In Progress · 1h</span></div>
    </div>
    <div style="max-width:680px;margin:0 auto;padding:0 16px">${msg({ who: JIWOO, name: 'Jiwoo Park', time: '1h', text: `Repro’d. The relay drops background pushes that don’t set <span class="code">apns-priority: 5</span>.` })}</div></div>
    <div class="comp" style="padding-bottom:30px;max-width:712px;margin:0 auto"><span class="g gb">${I('plus', 24, '', 2)}</span><div class="g field"><span style="flex:1">Leave a comment</span></div></div>
  </div>
  <div class="insp" style="padding:96px 24px 0">
    <div class="sec" style="margin-top:0;margin-bottom:8px">Properties</div>
    ${prop('Status', `${st('progress', 18)}In Progress`)}
    ${prop('Priority', `${pri(2)}High`)}
    ${prop('Assignee', `${av(JIWOO, 20)}Jiwoo Park`)}
    ${prop('Labels', `<span class="chip" style="height:28px;font-size:14px"><i class="ldot" style="background:oklch(0.62 0.19 25)"></i>bug</span><span class="chip" style="height:28px;font-size:14px"><i class="ldot" style="background:oklch(0.6 0.15 255)"></i>ios</span>`)}
    ${prop('Project', `${projectIcon(290, 18)}iOS app`)}
    ${prop('Cycle', `${I('refresh-cw', 16, 'muted', 2)}Cycle 12`)}
    ${prop('Due date', `<span class="due-soon" style="display:flex;gap:8px;align-items:center">${I('calendar', 16, '', 2)}Dec 24</span>`)}
    ${prop('Created', '<span class="muted">Dec 19 by Sam Lee</span>')}
  </div>`;
}

function render(mode) {
  document.body.className = `mode-${mode}`;
  document
    .querySelectorAll('.page-toggle button')
    .forEach((button) => button.classList.toggle('on', button.dataset.mode === mode));
}

let number = 0;
document.getElementById('screens').innerHTML = screens
  .map(
    (group) =>
      `<section><h2 class="group-title">${group.group}</h2><p class="group-note">${group.note}</p><div class="group-grid">${group.items
        .map((item) => {
          number += 1;
          const html = item.html();
          return `<article><div class="card-head"><b>${String(number).padStart(2, '0')}</b><h3>${item.name}</h3></div><p class="card-note">${item.note}</p><div class="pair" style="${item.pad ? 'flex-direction:column' : ''}"><div class="t-light t-light-frame">${html}</div><div class="t-dark t-dark-frame">${html}</div></div></article>`;
        })
        .join('')}</div></section>`,
  )
  .join('');

let saved = 'both';
try {
  saved = localStorage.getItem('mockup-mode') || 'both';
} catch {}
render(saved);
document.querySelectorAll('.page-toggle button').forEach((button) =>
  button.addEventListener('click', () => {
    render(button.dataset.mode);
    try {
      localStorage.setItem('mockup-mode', button.dataset.mode);
    } catch {}
  }),
);
