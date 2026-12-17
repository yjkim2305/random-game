// 게임 목록. 새 게임은 파일을 하나 만들고 여기에 import 해서 배열에 추가하면 된다.
//
// 게임 모듈 형식:
// export default {
//   id: 'unique-id',
//   name: '게임 이름',
//   icon: '🎯',
//   description: '한 줄 설명',
//   minPlayers: 2,
//   // el: 게임을 그릴 DOM 요소
//   // participants: [{id, name}]  (이번 판 참가자)
//   // finish(winner): 당첨자 {id, name}를 넘기면 결과 화면으로 이동
//   // 반환값(선택): 화면을 떠날 때 호출되는 정리 함수 (타이머·애니메이션 해제)
//   mount(el, { participants, finish }) { ... return () => {} },
// };
//
// 당첨자 결정은 js/random.js 의 randomInt / pick / shuffle 을 사용한다 (crypto 기반).
// 효과음·컨페티는 js/fx.js 를 사용한다.

import island from './island/index.js';
import snail from './snail/index.js';
import plinko from './plinko.js';
import pirate from './pirate.js';
import bomb from './bomb.js';
import gacha from './gacha.js';
import claw from './claw.js';
import royale from './royale/index.js';
import balloon from './balloon.js';
import croc from './croc.js';
import penguin from './penguin.js';
import tower from './tower.js';

export const GAMES = [
  island,
  snail,
  plinko,
  pirate,
  bomb,
  gacha,
  claw,
  royale,
  balloon,
  croc,
  penguin,
  tower,
];
