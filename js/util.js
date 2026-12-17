import { randomInt } from './random.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** HTML 이스케이프: 참가자 이름 등 외부 입력은 반드시 거쳐서 출력한다. */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
}

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 방 코드 (헷갈리는 0/O, 1/I 제외) */
export function makeCode(len = 6) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_CHARS[randomInt(CODE_CHARS.length)];
  return s;
}

export function uid(len = 12) {
  let s = '';
  for (let i = 0; i < len; i++) s += ID_CHARS[randomInt(ID_CHARS.length)];
  return s;
}
