# opencompany iOS 앱

기준은 하나, 품질이다. 이 문서는 v0.1에서 실제로 만든 구조와 그렇게 정한 이유를 적는다.

## 원칙

- iOS 앱처럼 보이고 움직인다. 시스템 부품, 제스처, Liquid Glass, Dynamic Type, VoiceOver를 그대로 따른다.
- opencompany다움은 색, 상태 아이콘, 아바타 규칙, 정보 구조로 낸다. 웹 모양을 옮겨 그리지 않는다.
- 폰은 읽고 답하는 곳이다. 관리 화면(봇, API 키, 멤버, 보안, 워크스페이스 설정)은 웹에 두고 Settings에서 링크한다.
- 서버는 셀프 호스팅이다. 앱은 어느 서버에든 붙고, 너무 오래된 서버에는 업데이트를 부탁하는 화면을 띄운다.

## 스택

Swift 6, SwiftUI, iOS 26 이상. 외부 의존성은 GRDB 하나다.

| 정한 것                                             | 이유                                                                                                                                                                                                                                                  |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 모델과 API를 손으로 쓴다                            | 앱이 쓰는 엔드포인트는 서른 개 남짓이다. 생성기를 쓰면 런타임 셋을 끌고 오는데, 손으로 쓴 `Endpoint<Response>` 하나가 더 작고 읽기 쉽다. 서버 열거형이 늘어도 깨지지 않게 `OpenEnum`으로 받는다. 실제 서버 응답을 저장한 fixture로 디코딩을 검사한다. |
| 타임라인은 SwiftUI `ScrollView` + `LazyVStack`      | iOS 26의 `defaultScrollAnchor(_:for:)`로 처음에는 아래에서 시작하고, 크기가 바뀌어도 아래를 지키고, 짧을 때는 위에 붙는다. 지난 메시지를 붙여도 위치가 그대로라 UIKit 컬렉션 뷰가 필요 없었다.                                                        |
| Markdown은 Foundation `AttributedString(markdown:)` | 문단, 목록, 인용, 코드, 표를 `PresentationIntent`로 묶어 블록마다 그린다. 멘션 `<@uuid>`는 이름 링크로 바꿔 색만 입힌다.                                                                                                                              |
| 이미지는 직접 불러온다                              | 아바타와 첨부만 있다. `URLCache`와 `NSCache`, ImageIO 썸네일 디코딩이면 충분하다.                                                                                                                                                                     |
| GRDB                                                | 기기 저장소. 화면은 저장소만 읽는다.                                                                                                                                                                                                                  |

통화와 페이지 편집은 v0.1에 없다. 페이지는 읽기만 한다.

## 화면

전체 목업은 [mockup/index.html](mockup/index.html)에 있다(iPhone, iPad, 라이트, 다크).

| 탭        | 내용                                                                                                                                                 |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home      | Projects, Favorites, 카테고리별 채널, Direct messages, Teams. 제목 메뉴로 워크스페이스 전환, 오른쪽 위 아바타는 Settings, 연필은 새 메시지와 새 이슈 |
| Inbox     | Unread와 All. 날짜로 묶고, 밀어서 완료                                                                                                               |
| My issues | 배정됨과 만든 것. 상태 범주, 상태 이름 순으로 묶고 우선순위로 정렬                                                                                   |
| Search    | `Tab(role: .search)`. 이슈, 메시지, 페이지                                                                                                           |

- 대화: 같은 사람이 이어 쓴 메시지는 묶고, 날짜 구분선, 입력 중 표시, 반응, 스레드 요약을 보인다. 길게 누르면 반응 한 줄과 스레드 답장, 복사, 수정, 삭제 메뉴가 뜬다. 작성기는 `@` 멘션 자동 완성과 스레드에서 "채널에도 보내기"를 지원한다.
- 이슈: 제목, 줄바꿈되는 속성 칩(Status, Priority, Assignee, Labels, Project, Due), 설명, 활동, 댓글.
- iPad: `NavigationSplitView` 사이드바. 스레드는 `inspector`로 옆에 연다.

## 데이터

- 화면은 GRDB만 읽는다(`Live<Value>`가 `ValueObservation`을 감싼다). 네트워크는 저장소에 쓰기만 한다. 그래서 앱은 열자마자 지난 상태로 뜨고, 오프라인에서도 읽힌다.
- 저장소는 계정마다 SQLite 파일 하나다. 표는 `entity(kind, scope, key, parent, thread, sort, json)` 하나이고, 모델은 `Record`로 자기 열 값을 정한다. 내용이 같으면 쓰지 않아 관찰이 쓸데없이 깨지 않는다.
- 실시간: 앱이 앞에 있으면 `GET /workspaces/{id}/events/stream?after=`(SSE)를 따라간다. 커서가 없거나 10분 넘게 멈췄다가 돌아오면 전부 다시 받는다. 이벤트는 해당 대상을 다시 받거나(350ms 안에 몰리면 한 번) 저장소에 바로 반영한다. presence와 typing도 같은 스트림으로 온다.
- 보내기: 메시지는 UUIDv7 id로 outbox(`Draft`)에 먼저 쓰고 화면에 바로 보인다. 서버가 같은 id를 멱등하게 받으니 다시 보내도 두 번 올라가지 않는다. 오프라인이면 기다렸다가 연결되면 보내고, 그 밖의 실패는 다시 보내기와 버리기를 붙인다. 시각이 너무 지난 id는 새 id로 바꿔 보낸다.
- 반응, 읽음, 이슈 속성 변경은 저장소에 먼저 반영하고, 실패하면 서버 값으로 되돌린다.

## 서버 변경

### 로그인: 시스템 인증 창 + PKCE

1. 앱이 verifier를 만들고 `ASWebAuthenticationSession`(ephemeral)으로 `{server}/auth/mobile?challenge=`를 연다.
2. 사람은 서버 자신의 로그인 화면에서 비밀번호, Google, 초대 링크 중 무엇으로든 들어온다.
3. 서버가 `opencompany://auth?code=`로 돌려보낸다.
4. 앱이 `POST /auth/mobile { code, verifier }`로 `ocs_` 세션 토큰을 받아 App Group 키체인에 둔다.

셀프 호스팅 도메인은 앱과 연결(webcredentials)할 수 없어서 네이티브 입력란에는 저장된 비밀번호와 패스키가 뜨지 않는다. 인증 창에서는 다 뜨고, 서버에 로그인 방식이 늘어도 앱은 그대로다(RFC 8252). 데스크톱과 같은 일회용 코드 저장소(`auth/app-sign-in.ts`)를 쓴다.

- `identify`는 `Authorization: Bearer`에서 `ocs_` 세션 토큰도 받는다. API 키(`oc_`)와 접두사로 구별한다.
- `POST /auth/sign-out`은 bearer 세션도 끝낸다.
- `/auth/options`에 `mobile: true`가 있으면 앱을 받는 서버다. 없으면 앱이 서버 업데이트 화면을 띄운다.

### 푸시: Web Push 그대로, 중계는 minocorp

셀프 호스팅 서버는 우리 APNs 키를 가질 수 없다. 그래서 `apps/push-relay`를 `opencompany-push.minocorp.io`에 둔다.

```
서버 ──Web Push(VAPID, aes128gcm)──▶ 중계 ──APNs──▶ NSE가 풀어서 보여 줌
```

- 서버는 바뀌지 않았다. 앱이 중계에서 받은 주소를 보통 Web Push 구독처럼 서버에 등록하면, 서버는 웹 브라우저에 보내듯 보낸다.
- 앱은 계정마다 P-256 키와 auth 비밀을 만들어 App Group 키체인에 둔다. 서버는 RFC 8291로 암호화하니 중계와 Apple은 암호문만 본다. NSE가 계정마다 키를 대어 풀고, 제목, 본문, 스레드 묶음(tag), 열 링크를 채운다.
- 중계는 아무것도 저장하지 않는다. 기기 토큰, 환경, 서버 VAPID 키 해시를 AES-GCM으로 봉인해 구독 주소에 넣는다. 그 주소는 중계만 열 수 있고, 같은 서버 키로 서명한 요청만 받는다. 다른 중계를 겨냥한 토큰은 `aud`가 달라 거절한다.
- APNs가 토큰이 죽었다고 하면 410을 돌려주고, 서버는 웹 푸시와 같은 규칙으로 구독을 지운다.

## 디자인 시스템

- 색: `apps/ios/tools/colors.ts`가 `packages/ui/src/styles/tokens.css`에서 Asset Catalog(라이트, 다크, Display P3)를 만든다. 생성물과 토큰이 다르면 CI가 실패한다.
- 글꼴은 시스템 글꼴과 Dynamic Type 단계, 아이콘은 SF Symbols다. 웹에만 있는 모양(이슈 상태, 우선순위 막대, 프로젝트 육각형)은 웹과 같은 모양으로 그린다.
- 사람 아바타는 원, 봇과 워크스페이스는 둥근 네모. 사진이 없으면 id로 만든 그라데이션이고 글자는 넣지 않는다(웹과 같은 FNV-1a, oklch 규칙).
- 한 면 안에서는 선과 띠 대신 간격과 글자로 묶는다. 유리 효과는 시스템 막대와 작성기에만 쓴다.

## 저장소

```
apps/ios/
  project.yml                    XcodeGen. OpenCompany.xcodeproj는 만들어 쓰고 커밋하지 않는다
  App/                           진입점, AppDelegate(푸시 토큰, 알림 열기), 아이콘
  Notifications/                 Notification Service Extension
  AppUITests/                    서버를 상대로 모든 화면을 도는 투어
  Packages/OpenCompanyKit/
    Sources/OpenCompanyKit/      모델, API, 계정, 저장소, 동기화, 푸시 (UI 없음, NSE도 씀)
    Sources/OpenCompanyUI/       디자인, 화면
  tools/                         색 생성, 아이콘 그리기
```

- 번들 ID는 `ai.minocorp.opencompany`, NSE는 `.notifications`, App Group은 `group.ai.minocorp.opencompany`. URL 스킴은 `opencompany`(데스크톱과 같다).
- 할 일은 `mise run ios:<task>`에 있다(generate, test, tour, archive, colors, icon).

## 검사와 배포

- Swift Testing: 모델 디코딩(실제 응답 fixture), 날짜, SSE 파서, 요청 만들기, 저장소와 관찰, Web Push 복호화(`web-push`로 만든 예제), 멘션.
- `mise run ios:tour`: 로그인부터 대화, 스레드, 페이지, 프로젝트, 설정, 인박스, 이슈, 검색까지 돌며 화면을 찍는다. 시뮬레이터 모양을 바꿔 라이트와 다크, iPhone과 iPad로 돌린다.
- CI는 `xcode-27` 러너에서 Kit 검사와 앱 빌드를 돌린다.
- 출시는 서버와 따로, `ios-v*` 태그로 TestFlight에 올린다(`.github/workflows/testflight.yml`). 버전은 `project.yml`의 `MARKETING_VERSION`이고 태그와 맞아야 한다.

## 다음

[v0.2](v0.2.md): 봇 메시지, 첨부, 알림, 공유 확장, 통화, 페이지 편집, 사이클, 채널, 한국어. 화면은 [mockup/v0.2.html](mockup/v0.2.html).

## 결정

### 푸시 중계는 minocorp가 운영한다

다른 길은 모두 막혀 있다. 서버마다 앱을 따로 빌드하는 길은 일반 사용자가 할 수 없고, 백그라운드 가져오기는 iOS가 횟수를 줄여 알림이 몇 시간씩 늦고, 연결을 계속 붙잡는 것은 iOS가 허용하지 않는다. Zulip, Mattermost, Rocket.Chat, Matrix도 같은 답을 냈다.

중계 형식은 새로 만들지 않고 Web Push로 정했다. 서버는 이미 Web Push를 보내니 바꿀 것이 없고, 암호화(RFC 8291)와 보낸 서버 확인(VAPID)이 표준으로 붙어 온다.

### Android는 나중에 Compose 네이티브로 만든다

두 플랫폼이 같이 쓰는 것은 처음부터 Swift 밖에 있다. API는 공개 REST, 색은 `tokens.css`, 푸시는 같은 중계와 같은 Web Push 형식이다. Android를 만들 때 다시 짜는 것은 화면과 저장소뿐이다.
