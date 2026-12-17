// 달팽이 경주 이벤트. 여기만 고치면 이벤트를 추가/수정할 수 있다.
//   mult   : 이벤트 동안 속도 배율 (0 = 멈춤, 음수 = 뒤로)
//   dur    : 지속 시간(초) [최소, 최대]
//   fx     : 그림 효과 (draw.js 에서 처리)
//   then   : 끝난 뒤 이어지는 이벤트 id
//   weight : 뽑힐 확률 가중치
//   text(n, other) : 중계 문구 (other = 같은 조의 다른 달팽이 이름)

export const EVENTS = [
  { id: 'sleep', emoji: '💤', label: '졸음', mult: 0, dur: [2, 3.2], fx: 'sleep', weight: 10, text: (n) => `${n}, 경기 중에 꾸벅꾸벅 졸기 시작!` },
  { id: 'salt', emoji: '🧂', label: '소금 밟음', mult: 0.3, dur: [2.2, 3], fx: 'sweat', weight: 9, text: (n) => `${n}, 소금을 밟았다! 으아아 따가워!` },
  { id: 'turbo', emoji: '🚀', label: '터보 부스터', mult: 3, dur: [1.2, 1.8], fx: 'flame', weight: 7, text: (n) => `${n}, 터보 부스터 점화! 슝-!` },
  { id: 'strawberry', emoji: '🍓', label: '딸기 발견', mult: 0, dur: [1.4, 1.9], fx: 'eat', then: 'sugar', weight: 7, text: (n) => `${n}, 길가의 딸기를 발견하고 냠냠` },
  { id: 'sugar', emoji: '⚡', label: '당 충전!', mult: 1.7, dur: [2, 2.6], fx: 'flame', weight: 0, text: (n) => `${n}, 당 충전 완료! 폭주한다!` },
  { id: 'lettuce', emoji: '🥬', label: '상추 간식', mult: 0, dur: [1.1, 1.5], fx: 'eat', then: 'fresh', weight: 6, text: (n) => `${n}, 싱싱한 상추 한 입` },
  { id: 'fresh', emoji: '✨', label: '기운 번쩍', mult: 1.45, dur: [1.8, 2.4], fx: 'sparkle', weight: 0, text: (n) => `${n}, 상추 먹고 기운이 번쩍!` },
  { id: 'bird', emoji: '🐦', label: '새 등장!', mult: 0, dur: [1.6, 2.4], fx: 'hide', weight: 6, text: (n) => `새가 나타났다! ${n}, 껍질 속으로 쏙` },
  { id: 'mushroom', emoji: '🍄', label: '거대화 버섯', mult: 1.3, dur: [3, 4], fx: 'big', weight: 5, text: (n) => `${n}, 버섯 먹고 거대 달팽이로 변신!` },
  { id: 'dizzy', emoji: '🌀', label: '어지러워', mult: -0.4, dur: [1, 1.5], fx: 'dizzy', weight: 6, text: (n) => `${n}, 빙글빙글 어지러워서 뒤로 간다` },
  { id: 'skate', emoji: '🛹', label: '스케이트보드', mult: 2.3, dur: [1.8, 2.4], fx: 'skate', weight: 5, text: (n) => `${n}, 스케이트보드를 주웠다! 이건 반칙 아닌가요?` },
  { id: 'love', emoji: '💘', label: '첫눈에 반함', mult: 0, dur: [1.8, 2.6], fx: 'hearts', weight: 5, text: (n, o) => `${n}, ${o}에게 첫눈에 반해 멈춰 섰다` },
  { id: 'rock', emoji: '🪨', label: '돌멩이 쿵', mult: 0, dur: [0.8, 1.2], fx: 'stun', weight: 6, text: (n) => `${n}, 돌멩이에 쿵! 눈앞에 별이 핑글` },
  { id: 'wind', emoji: '🍃', label: '순풍', mult: 1.5, dur: [2, 3], fx: 'leaves', weight: 6, text: (n) => `${n}, 등 뒤에서 순풍이 분다` },
  { id: 'bubble', emoji: '🫧', label: '비눗방울 탑승', mult: 1.9, dur: [1.6, 2.2], fx: 'bubble', weight: 4, text: (n) => `${n}, 비눗방울을 타고 둥실둥실` },
  { id: 'selfie', emoji: '📸', label: '셀카 타임', mult: 0, dur: [1.2, 1.6], fx: 'flash', weight: 5, text: (n) => `${n}, 경기 중에 셀카 찰칵` },
  { id: 'rainbow', emoji: '🌈', label: '무지개 슬라임', mult: 1.6, dur: [2.2, 3], fx: 'rainbow', weight: 4, text: (n) => `${n}, 무지개 슬라임 각성!` },
  { id: 'cold', emoji: '🥶', label: '그늘이 추워', mult: 0.55, dur: [2, 2.6], fx: 'cold', weight: 5, text: (n) => `${n}, 그늘에 들어가더니 덜덜 떤다` },
  { id: 'ants', emoji: '🐜', label: '개미 행렬', mult: 0, dur: [1.6, 2.2], fx: 'ants', weight: 5, text: (n) => `${n}, 개미 행렬이 지나갈 때까지 대기 중` },
  { id: 'music', emoji: '🎵', label: '신나는 음악', mult: 1.3, dur: [2, 2.6], fx: 'notes', weight: 5, text: (n) => `${n}, 음악에 맞춰 리듬 타며 전진` },
  { id: 'roll', emoji: '🔄', label: '껍질 굴리기', mult: 2.6, dur: [1, 1.4], fx: 'roll', weight: 4, text: (n) => `${n}, 껍질 속에 쏙 들어가 데굴데굴!` },
  { id: 'lightning', emoji: '⚡', label: '번개 맞음', mult: 0, dur: [1.6, 2], fx: 'zap', weight: 2, text: (n) => `${n}, 마른하늘에 날벼락! 머리가 뽀글뽀글` },
  { id: 'coffee', emoji: '☕', label: '모닝커피', mult: 1.7, dur: [2, 2.8], fx: 'jitter', weight: 4, text: (n) => `${n}, 에스프레소 원샷! 눈이 번쩍` },
  { id: 'puddle', emoji: '💧', label: '물웅덩이 슬라이딩', mult: 2, dur: [1, 1.4], fx: 'slide', weight: 4, text: (n) => `${n}, 물웅덩이에서 미끄럼 슝` },
  { id: 'lost', emoji: '🗺️', label: '길을 잃음', mult: -0.25, dur: [1.4, 1.8], fx: 'lost', weight: 4, text: (n) => `${n}, 어? 여기가 어디지? 거꾸로 간다` },
  { id: 'cheer', emoji: '📣', label: '응원 받음', mult: 1.35, dur: [2, 2.6], fx: 'sparkle', weight: 5, text: (n) => `관중석에서 ${n} 응원 함성! 힘이 난다` },
  { id: 'yawn', emoji: '🥱', label: '하품', mult: 0.4, dur: [1, 1.4], fx: 'sleep', weight: 4, text: (n) => `${n}, 하아아암- 크게 하품` },
];

export const GLOBAL_EVENTS = [
  { id: 'rain', emoji: '🌧️', label: '비가 온다!', mult: 1.25, dur: 4, text: '비가 내린다! 신난 달팽이들 모두 속도 업' },
  { id: 'heat', emoji: '☀️', label: '뙤약볕', mult: 0.75, dur: 3.5, text: '뙤약볕이 쨍쨍… 모두 느릿느릿' },
];

export const BY_ID = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
