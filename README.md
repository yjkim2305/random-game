# 🎲 랜덤 선택 게임

여러 명 중 한 명을 공정하게 뽑는 게임 모음입니다. 로그인 없이 GitHub Pages에서 바로 동작하는 정적 사이트입니다(빌드 과정 없음).

## 참가 방식

| 방식 | 설명 |
|---|---|
| ✍️ 직접 입력 | 이름을 줄바꿈/쉼표로 입력하거나 인원 수로 `1번 ~ N번`을 만들고 게임을 고릅니다 (최대 200명). |
| 📱 QR 참가 | 방장 화면에 QR이 뜹니다. 휴대폰으로 스캔해 이름을 넣고 들어온 사람들로 게임을 합니다. 결과(당첨/꽝)는 각자 휴대폰에도 표시됩니다. |

결과 화면에서 `같은 게임 다시`, `당첨자 빼고 다시`, `당첨자 빼고 다른 게임 선택`, `다른 게임 선택`을 고를 수 있습니다.

## 게임

| 게임 | 내용 |
|---|---|
| 🏝️ 무인도 리얼리티 | 수송기에서 낙하산으로 섬에 내린 참가자들이 생존 일지 이벤트(코코넛, 운석, 상어, 쓰나미, 회오리, 구조 헬기…)로 탈락합니다. 밤이 지날 때마다 밀물이 차올라 안전지대가 줄어듭니다. `최후의 생존자 당첨` 또는 `첫 탈락자 당첨`을 고를 수 있고, 1/2/4배속을 지원합니다. |
| 🐌 달팽이 경주 | 귀여운 달팽이들이 느릿느릿 달리다 졸음, 소금, 터보 부스터 등 26가지 이벤트가 터집니다. 12마리를 넘으면 조별 예선(조당 최대 10마리, 4개 조 동시) 후 각 조 1등이 결승에 갑니다. `1등 당첨` 또는 `꼴등 당첨`. 이벤트는 `js/games/snail/events.js` 에서 고칩니다. |
| 🎡 룰렛 | 휠을 돌리면 관성으로 감속해 멈춘 칸이 당첨입니다. 버튼을 누르거나 휠을 쓸어서 돌립니다. |

당첨자는 게임을 시작하는 순간 `crypto.getRandomValues`로 정해지고, 애니메이션은 그 결과를 보여줄 뿐입니다.

## 배포 (GitHub Pages)

1. GitHub에 저장소를 만들고 이 폴더 전체를 push 합니다.
2. 저장소 **Settings → Pages**에서 Source를 `Deploy from a branch`, 브랜치 `main`, 폴더 `/ (root)`로 저장합니다.
3. 1~2분 뒤 `https://<계정>.github.io/<저장소>/` 에서 열립니다.

## 로컬 실행

ES 모듈을 쓰므로 파일을 더블클릭하지 말고 로컬 서버로 엽니다.

```bash
python -m http.server 8000
# http://localhost:8000
```

QR 참가를 같은 와이파이의 휴대폰으로 시험하려면 `http://<PC의 IP>:8000`으로 접속한 화면에서 QR을 띄우세요.

## QR 참가 설정 (Supabase)

QR 참가는 Supabase를 씁니다. 별도 서버는 필요 없습니다.

1. Supabase 대시보드 → **SQL Editor** 에 `supabase/schema.sql` 전체를 붙여넣고 **Run**.
   - `rg_rooms`, `rg_players` 테이블과 `rg_*` 함수만 만들고, 기존 테이블은 건드리지 않습니다.
   - 같은 이름의 다른 테이블이 이미 있으면 아무것도 바꾸지 않고 중단합니다. 여러 번 실행해도 안전합니다.
2. `js/config.js` 에 Project URL과 publishable(anon) 키를 넣습니다. (원래 공개용 키라 GitHub에 올려도 됩니다. secret/service_role 키는 넣지 마세요.)

동작 방식
- Realtime 대신 DB 함수 + 폴링(방장 2초, 참가자 2.5~3초)을 씁니다. 무료 플랜 Realtime은 초당 메시지 100개 한도라 100명에게 한 번 보내기만 해도 걸리기 때문입니다. 100명 기준 초당 약 36건 요청입니다.
- 테이블은 직접 읽거나 쓸 수 없고 함수로만 접근합니다. 결과 기록은 방을 만든 방장 토큰이 있어야 해서 참가자가 조작할 수 없습니다.
- 방장이 새로고침해도 같은 탭이면 같은 방이 복구됩니다. 하루 넘게 안 쓴 방은 다음 방을 만들 때 자동 삭제됩니다.
- 휴대폰 결과는 방장 화면보다 1~3초 늦게 뜹니다.
- 무료 프로젝트는 오래 안 쓰면 일시정지됩니다. 행사 전에 대시보드에서 켜져 있는지 확인하세요.
- `js/config.js` 를 비우면 PeerJS(서버 없는 P2P)로 동작합니다. 인원이 적을 때만 권장합니다.

## 구조

```
supabase/schema.sql   QR 참가용 테이블·함수 (SQL Editor에서 실행)
index.html            방장 화면 (모드 선택 → 참가자 → 게임 선택 → 게임 → 결과)
join.html             QR로 들어온 참가자 화면
css/style.css
js/app.js             방장 화면 흐름
js/join.js            참가자 화면
js/config.js          Supabase 설정
js/room.js            QR 방 연결 방식 선택
js/room-supabase.js   QR 방 (Supabase, 기본)
js/room-peer.js       QR 방 (PeerJS, 대체)
js/random.js          crypto 기반 randomInt / pick / shuffle
js/fx.js              효과음(WebAudio 합성), 컨페티
js/games/index.js     게임 목록
js/games/roulette.js
js/games/island/      무인도 리얼리티
  index.js            진행, 카메라, 연출
  terrain.js          섬 지도 절차적 생성
  draw.js             사람, 수송기, 낙하산, 헬기, 보트 그리기
  events.js           생존 일지 문구 (여기서 이벤트 추가/수정)
```

## 게임 추가하기

`js/games/` 에 파일을 만들고 `js/games/index.js` 의 `GAMES` 배열에 넣습니다.

```js
import { randomInt } from '../random.js';

export default {
  id: 'my-game',
  name: '내 게임',
  icon: '🎯',
  description: '한 줄 설명',
  minPlayers: 2,
  mount(el, { participants, finish }) {
    // participants: [{ id, name }]
    const winner = participants[randomInt(participants.length)];
    // ... 연출 후
    finish(winner);
    return () => { /* 화면을 떠날 때 타이머 등 정리 */ };
  },
};
```
