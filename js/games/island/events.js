// 생존 일지 이벤트. 여기만 고치면 문구·이벤트를 추가/수정할 수 있다.
// type: 연출 방식
//   drop     위에서 떨어져 맞음 (kind: 'meteor' 폭발, 'splat' 철퍽)
//   collapse 그 자리에서 쓰러짐
//   wave     파도에 휩쓸림        tornado 회오리에 날아감
//   shore    바다로 끌려감        leave   배 타고 떠남      lift 헬기로 들려감
// feed: 우측 상단 킬피드에 짧게 표시될 사유

export const SOLO = [
  { emoji: '🥥', type: 'drop', feed: '코코넛', text: (n) => `${n}, 떨어진 코코넛에 머리를 맞고 기절` },
  { emoji: '☄️', type: 'drop', kind: 'meteor', feed: '운석', text: (n) => `${n}, 하늘에서 떨어진 운석에 맞음. 확률 0.0001%` },
  { emoji: '💩', type: 'drop', kind: 'splat', feed: '갈매기', text: (n) => `${n}, 갈매기 똥 폭격을 맞고 멘탈 붕괴` },
  { emoji: '🍍', type: 'drop', feed: '파인애플', text: (n) => `${n}, 파인애플 따다가 파인애플에 맞음` },
  { emoji: '🦈', type: 'shore', feed: '상어', text: (n) => `${n}, 상어 지느러미가 귀여워서 만지러 갔다가 실종` },
  { emoji: '🐙', type: 'shore', feed: '문어', text: (n) => `${n}, 문어와 팔씨름하다 바다로 끌려감` },
  { emoji: '🚤', type: 'leave', feed: '탈출', text: (n) => `${n}, 지나가던 보트를 타고 혼자 탈출. 의리 없음` },
  { emoji: '🚁', type: 'lift', feed: '후송', text: (n) => `${n}, 구조 헬기에 실려 감 (사유: 배탈)` },
  { emoji: '🌊', type: 'wave', feed: '밀물', text: (n) => `${n}, 해변에서 낮잠 자다 밀물에 떠내려감` },
  { emoji: '🍄', type: 'collapse', feed: '독버섯', text: (n) => `${n}, 수상한 버섯을 먹고 쓰러짐` },
  { emoji: '🦀', type: 'collapse', feed: '게', text: (n) => `${n}, 게에게 엉덩이를 집혀 기절` },
  { emoji: '☀️', type: 'collapse', feed: '일사병', text: (n) => `${n}, 선크림을 안 발라 일사병으로 쓰러짐` },
  { emoji: '🐒', type: 'collapse', feed: '원숭이', text: (n) => `${n}, 원숭이에게 바나나를 뺏기고 의욕 상실` },
  { emoji: '🐍', type: 'collapse', feed: '뱀', text: (n) => `${n}, 덩굴인 줄 알고 뱀을 잡음` },
  { emoji: '🪸', type: 'collapse', feed: '산호', text: (n) => `${n}, 맨발로 산호를 밟고 주저앉음` },
];

export const DUO = [ // n: 탈락자, a: 다른 생존자
  { emoji: '🥥', type: 'drop', feed: '코코넛 투척', text: (n, a) => `${n}, ${a}의 코코넛을 훔치다 들켜서 코코넛으로 맞음` },
  { emoji: '🎣', type: 'shore', feed: '낚싯바늘', text: (n, a) => `${n}, ${a}가 던진 낚싯바늘에 걸려 바다로 끌려감` },
  { emoji: '🗳️', type: 'collapse', feed: '추방', text: (n, a) => `${a}의 고발로 ${n}, 부족회의에서 추방` },
  { emoji: '🍖', type: 'collapse', feed: '식중독', text: (n, a) => `${n}, ${a}가 구운 고기를 먹고 식중독` },
  { emoji: '🪨', type: 'drop', feed: '돌멩이', text: (n, a) => `${a}가 던진 돌이 튕겨서 ${n}에게 명중` },
];

export const GROUP = [ // ns: 탈락자 이름들
  { emoji: '🌪️', type: 'tornado', feed: '회오리', text: (ns) => `회오리바람 발생! ${ns} 날아감` },
  { emoji: '🌊', type: 'wave', feed: '쓰나미', text: (ns) => `거대한 쓰나미 발생! ${ns} 휩쓸려 감` },
  { emoji: '🦈', type: 'shore', feed: '상어 떼', text: (ns) => `상어 떼 출몰! ${ns} 실종` },
  { emoji: '🚢', type: 'leave', feed: '유람선', text: (ns) => `유람선이 지나간다! ${ns} 손 흔들다 같이 떠남` },
  { emoji: '🍖', type: 'collapse', feed: '단체 식중독', text: (ns) => `${ns}, 덜 익은 멧돼지 고기를 나눠 먹고 단체 식중독` },
  { emoji: '☄️', type: 'drop', kind: 'meteor', feed: '유성우', text: (ns) => `유성우가 쏟아진다! ${ns} 기절` },
];

export const FILLER = [ // 탈락 없음
  { emoji: '🐟', text: (n) => `${n}, 맨손으로 물고기를 잡았다` },
  { emoji: '🔥', text: (n) => `${n}, 드디어 불 피우기 성공!` },
  { emoji: '🏖️', text: (n) => `${n}, 모래성을 쌓으며 현실 도피 중` },
  { emoji: '📜', text: (n) => `${n}, 병 속 편지를 발견했다. 내용: "나도 갇힘"` },
  { emoji: '🛖', text: (n) => `${n}, 야자잎으로 오두막을 지었다` },
  { emoji: '⭐', text: (n) => `${n}, 밤하늘을 보며 집에 두고 온 치킨을 생각했다` },
  { emoji: '🥥', text: (n) => `${n}, 코코넛을 깨는 데 3시간 걸렸다` },
  { emoji: '🦜', text: (n) => `${n}, 앵무새에게 자기 이름을 가르쳤다` },
  { emoji: '📦', text: (n) => `${n}, 떠내려온 보급 상자를 주웠다. 안에는 수건 한 장` },
];
