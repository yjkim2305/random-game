// 공정한 추첨을 위해 Math.random 대신 crypto.getRandomValues 사용.

/** 0 이상 n 미만 정수 (모듈로 편향 없음) */
export function randomInt(n) {
  if (!Number.isInteger(n) || n <= 0) throw new Error(`randomInt: invalid n=${n}`);
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  let x;
  do {
    crypto.getRandomValues(buf);
    x = buf[0];
  } while (x >= limit);
  return x % n;
}

/** 배열에서 무작위 원소 1개 */
export function pick(arr) {
  return arr[randomInt(arr.length)];
}

/** 새 배열로 섞어서 반환 (Fisher-Yates) */
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
