// 배틀로얄 시뮬레이터 전용 스타일 (모듈에서 한 번만 주입)
const CSS = `
.ry { display: flex; flex-direction: column; gap: 14px;
  --ry-gold: #ffd23f; --ry-red: #ff4655; --ry-cyan: #43e0ff; --ry-panel: rgba(9, 13, 19, .7);
  --ry-num: Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Arial Narrow', system-ui, sans-serif;
  --ry-kr: Bahnschrift, system-ui, -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif;
}
.ry-scene {
  position: relative; width: 100%; aspect-ratio: 16 / 10; overflow: hidden; border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, .14); background: #1a2418; user-select: none; font-family: var(--ry-kr);
  box-shadow: 0 26px 60px rgba(0, 0, 0, .6), 0 0 0 1px rgba(0, 0, 0, .5);
}
@media (max-width: 600px) { .ry-scene { aspect-ratio: 3 / 4; } }
.ry-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.ry-hud { position: absolute; inset: 0; pointer-events: none; z-index: 3; transition: opacity .4s; }
.ry-hud.off { opacity: 0; }

/* 페이즈 */
.ry-phase { position: absolute; left: 12px; top: 12px; min-width: 176px; }
.ry-phase-head { display: flex; align-items: center; gap: 8px; }
.ry-phase-n {
  background: var(--ry-gold); color: #15110a; font: 900 .74rem/1 var(--ry-num); letter-spacing: .14em;
  padding: 4px 9px 3px; transform: skewX(-14deg); box-shadow: 0 2px 8px rgba(0, 0, 0, .4);
}
.ry-phase-t { font: 800 1.15rem/1 var(--ry-num); color: #fff; text-shadow: 0 2px 4px #000; font-variant-numeric: tabular-nums; }
.ry-phase-sub { margin-top: 6px; font-size: .7rem; font-weight: 700; color: #d7e7ff; letter-spacing: .03em; text-shadow: 0 1px 3px #000; }
.ry-bar { height: 4px; margin-top: 4px; background: rgba(255, 255, 255, .16); border-radius: 2px; overflow: hidden; }
.ry-bar i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, #8fe9ff, #fff); }
.ry-phase.shrink .ry-phase-n { background: var(--ry-cyan); }
.ry-phase.shrink .ry-bar i { background: linear-gradient(90deg, #3d6bff, var(--ry-cyan)); animation: ryBlink .5s infinite alternate; }
.ry-phase.drop .ry-phase-n { background: #fff; }
.ry-loc { margin-top: 6px; display: inline-flex; gap: 5px; align-items: center; font-size: .72rem; font-weight: 800; color: #fff;
  background: rgba(0, 0, 0, .35); padding: 2px 8px; border-radius: 3px; text-shadow: 0 1px 2px #000; }
@keyframes ryBlink { from { opacity: .55; } to { opacity: 1; } }

/* 나침반 */
.ry-compass { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); width: 30%; height: 30px; overflow: hidden;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 22%, #000 78%, transparent); mask-image: linear-gradient(90deg, transparent, #000 22%, #000 78%, transparent); }
.ry-compass-strip { position: absolute; left: 50%; top: 0; height: 100%; display: flex; will-change: transform; }
.ry-compass-strip span { width: 24px; flex: none; text-align: center; font: 700 .62rem/1 var(--ry-num); color: rgba(255, 255, 255, .7);
  padding-top: 13px; position: relative; text-shadow: 0 1px 2px #000; }
.ry-compass-strip span::before { content: ''; position: absolute; left: 50%; top: 2px; width: 1px; height: 7px; background: rgba(255, 255, 255, .6); }
.ry-compass-strip span.c { color: #fff; font-size: .8rem; font-weight: 900; padding-top: 12px; }
.ry-compass-strip span.c::before { height: 9px; width: 2px; background: #fff; }
.ry-compass-strip span.n { color: var(--ry-gold); }
.ry-compass::after { content: ''; position: absolute; left: 50%; bottom: 0; transform: translateX(-50%);
  border: 4px solid transparent; border-bottom-color: var(--ry-gold); }

/* 상단 우측 수치 */
.ry-stats { position: absolute; right: 12px; top: 12px; display: flex; gap: 6px; }
.ry-stat { display: flex; align-items: center; gap: 7px; padding: 4px 12px 4px 14px; background: var(--ry-panel);
  clip-path: polygon(8px 0, 100% 0, calc(100% - 8px) 100%, 0 100%); backdrop-filter: blur(6px); }
.ry-stat span { font-size: .64rem; font-weight: 800; letter-spacing: .1em; color: #a9b6c6; }
.ry-stat b { font: 900 1.25rem/1 var(--ry-num); color: #fff; font-variant-numeric: tabular-nums; }
.ry-stat.alive b { color: var(--ry-gold); }
.ry-stat.alive.bump b { animation: ryBump .35s; }
.ry-stat.kl b { font: 900 .86rem/1.2 var(--ry-kr); max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ry-stat.kl em { font: 900 1rem/1 var(--ry-num); color: var(--ry-red); font-style: normal; }
@keyframes ryBump { 40% { transform: scale(1.35); color: #fff; } }

/* 킬피드 */
.ry-feed { position: absolute; right: 12px; top: 50px; list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column;
  align-items: flex-end; gap: 3px; max-width: 48%; }
.ry-feed li { display: flex; align-items: center; gap: 6px; padding: 3px 10px 3px 26px; font-size: .78rem; font-weight: 800; color: #fff;
  background: linear-gradient(90deg, rgba(9, 13, 19, 0), rgba(9, 13, 19, .82) 22px); white-space: nowrap; max-width: 100%;
  animation: ryFeedIn .35s cubic-bezier(.2, .9, .3, 1.25); transition: opacity .6s, transform .6s; text-shadow: 0 1px 2px #000; }
.ry-feed li .k, .ry-feed li .v { overflow: hidden; text-overflow: ellipsis; max-width: 9em; }
.ry-feed li .v { color: #ff6f6f; }
.ry-feed li .w { font-size: .92rem; filter: drop-shadow(0 0 4px rgba(255, 255, 255, .35)); }
.ry-feed li.hl { box-shadow: inset -3px 0 0 var(--ry-gold); }
.ry-feed li.out { opacity: 0; transform: translateX(24px); }
@keyframes ryFeedIn { from { transform: translateX(40px); opacity: 0; } to { transform: none; opacity: 1; } }

/* 관전 카드 */
.ry-spec { position: absolute; left: 12px; bottom: 12px; width: 200px; padding: 7px 10px 8px; background: var(--ry-panel);
  border-left: 3px solid var(--ry-gold); backdrop-filter: blur(6px); transition: opacity .3s; }
.ry-spec-top { display: flex; justify-content: space-between; font: 800 .6rem/1 var(--ry-kr); letter-spacing: .12em; color: #9fb0c2; }
.ry-spec-top em { font-style: normal; color: var(--ry-gold); }
.ry-spec-name { font-size: 1rem; font-weight: 900; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin: 4px 0 6px; }
.ry-hp { height: 8px; position: relative; background: rgba(255, 255, 255, .12); transform: skewX(-16deg); overflow: hidden; }
.ry-hp i { position: absolute; left: 0; top: 0; bottom: 0; width: 100%; }
.ry-hp .lag { background: #ff4655; transition: width .7s .2s; }
.ry-hp .cur { background: linear-gradient(#fff, #cfd5dc); transition: width .2s; }
.ry-hp.low .cur { background: linear-gradient(#ff9a9a, #ff4655); }
.ry-gear { display: flex; gap: 4px; margin-top: 6px; }
.ry-gear span { font: 800 .6rem/1 var(--ry-num); padding: 3px 5px; border: 1px solid rgba(255, 255, 255, .22); color: #e4ebf2; background: rgba(255, 255, 255, .05); }
.ry-gear span.g { border-color: var(--ry-gold); color: var(--ry-gold); }

/* 미니맵 */
.ry-mini { position: absolute; right: 12px; bottom: 12px; width: clamp(92px, 19%, 164px); height: auto; aspect-ratio: 1;
  border: 2px solid rgba(255, 255, 255, .55); border-radius: 6px; box-shadow: 0 6px 18px rgba(0, 0, 0, .55); background: #1a2418; }

/* 자막 */
.ry-cap { position: absolute; left: 226px; right: calc(26px + clamp(92px, 19%, 164px)); bottom: 12px; display: flex; align-items: stretch;
  background: rgba(9, 13, 19, .8); backdrop-filter: blur(6px); opacity: 0; transform: translateY(14px); overflow: hidden;
  box-shadow: 0 8px 22px rgba(0, 0, 0, .45); border-radius: 4px; }
.ry-cap.show { animation: ryCapIn .38s cubic-bezier(.2, .9, .3, 1) forwards; }
@keyframes ryCapIn { to { opacity: 1; transform: none; } }
.ry-cap-icon { display: flex; align-items: center; justify-content: center; min-width: 46px; font-size: 1.35rem;
  background: linear-gradient(135deg, var(--ry-gold), #ff9a1f); }
.ry-cap.red .ry-cap-icon { background: linear-gradient(135deg, #ff6b6b, #c81d3a); }
.ry-cap.blue .ry-cap-icon { background: linear-gradient(135deg, #6ff0ff, #2f6bff); }
.ry-cap.green .ry-cap-icon { background: linear-gradient(135deg, #8dffb0, #1fae5b); }
.ry-cap-text { padding: 8px 12px; font-weight: 800; font-size: clamp(.8rem, 1.8vw, 1rem); line-height: 1.38; color: #fff; display: flex; align-items: center; }

/* 순위 알림 */
.ry-toast { position: absolute; left: 50%; top: 64%; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 10px;
  opacity: 0; z-index: 4; pointer-events: none; padding: 6px 18px 6px 12px; white-space: nowrap;
  background: linear-gradient(90deg, rgba(9, 13, 19, 0), rgba(9, 13, 19, .78) 18%, rgba(9, 13, 19, .78) 82%, rgba(9, 13, 19, 0)); }
.ry-toast .rk { font: italic 900 2.2rem/1 var(--ry-num); color: var(--ry-red); text-shadow: 0 2px 0 rgba(0, 0, 0, .5); }
.ry-toast .nm { display: flex; flex-direction: column; gap: 2px; }
.ry-toast .nm b { font-size: 1.05rem; color: #fff; font-weight: 900; }
.ry-toast .nm small { font-size: .72rem; color: #c3ccd6; font-weight: 700; letter-spacing: .06em; }

/* 배너 */
.ry-banner { position: absolute; left: 0; right: 0; top: 33%; text-align: center; opacity: 0; z-index: 4; pointer-events: none; }
.ry-banner .bar { padding: 10px 0 12px; background: linear-gradient(90deg, transparent, rgba(9, 13, 19, .86) 22%, rgba(9, 13, 19, .86) 78%, transparent);
  border-top: 1px solid rgba(255, 210, 63, .5); border-bottom: 1px solid rgba(255, 210, 63, .5); }
.ry-banner small { display: block; font: 800 .78rem/1 var(--ry-num); letter-spacing: .4em; color: var(--ry-gold); margin-bottom: 6px; }
.ry-banner b { display: block; font: italic 900 clamp(1.35rem, 4.4vw, 2.5rem)/1.1 var(--ry-kr); color: #fff; letter-spacing: .03em;
  text-shadow: 0 0 24px rgba(255, 210, 63, .35), 0 3px 0 rgba(0, 0, 0, .5); }
.ry-banner.red .bar { border-color: rgba(255, 70, 85, .6); } .ry-banner.red small { color: var(--ry-red); }
.ry-banner.blue .bar { border-color: rgba(67, 224, 255, .55); } .ry-banner.blue small { color: var(--ry-cyan); }

/* 1:1 */
.ry-vs { position: absolute; top: 52px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 10px; opacity: 0; transition: opacity .4s; z-index: 4; }
.ry-vs.on { opacity: 1; }
.ry-vs .side { width: 150px; padding: 6px 10px; background: var(--ry-panel); backdrop-filter: blur(6px); }
.ry-vs .side b { display: block; font-size: .9rem; font-weight: 900; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-bottom: 4px; }
.ry-vs .side.r { text-align: right; }
.ry-vs .side.r .ry-hp { transform: skewX(16deg) scaleX(-1); }
.ry-vs .mid { font: italic 900 1.4rem/1 var(--ry-num); color: var(--ry-gold); text-shadow: 0 0 14px rgba(255, 210, 63, .6); }

/* 우승 */
.ry-win { position: absolute; inset: 0; z-index: 6; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
  background: radial-gradient(ellipse at 50% 42%, rgba(40, 28, 6, .62), rgba(5, 8, 12, .86) 70%); backdrop-filter: blur(1.5px); opacity: 0; pointer-events: none; text-align: center; padding: 16px; }
.ry-win.on { animation: ryWinIn .6s ease-out forwards; }
@keyframes ryWinIn { from { opacity: 0; } to { opacity: 1; } }
.ry-win .t1 { font: italic 900 clamp(1.4rem, 4.6vw, 2.6rem)/1.1 var(--ry-kr); letter-spacing: .04em;
  background: linear-gradient(180deg, #fff6c8, #ffd23f 50%, #ff9a1f); -webkit-background-clip: text; background-clip: text; color: transparent;
  filter: drop-shadow(0 3px 0 rgba(0, 0, 0, .5)); }
.ry-win .t1.dead { background: linear-gradient(180deg, #ffd0d0, #ff4655); -webkit-background-clip: text; background-clip: text; }
.ry-win .nm { font: 900 clamp(1.8rem, 7vw, 3.6rem)/1.1 var(--ry-kr); color: #fff; text-shadow: 0 0 30px rgba(255, 210, 63, .5), 0 4px 0 rgba(0, 0, 0, .5);
  max-width: 92%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; animation: ryNm .7s cubic-bezier(.2, 1.4, .4, 1) both .15s; }
@keyframes ryNm { from { transform: scale(2.2); opacity: 0; filter: blur(8px); } to { transform: none; opacity: 1; filter: none; } }
.ry-win .meta { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; margin-top: 6px; }
.ry-win .meta span { font: 800 .78rem/1 var(--ry-kr); color: #fff; background: rgba(255, 255, 255, .1); border: 1px solid rgba(255, 255, 255, .18); padding: 6px 10px; }
.ry-win .meta span b { font-family: var(--ry-num); color: var(--ry-gold); font-size: .95rem; margin-left: 4px; }
.ry-win .board { margin-top: 10px; display: flex; flex-direction: column; gap: 3px; min-width: min(280px, 86%); }
.ry-win .board div { display: flex; justify-content: space-between; gap: 12px; font-size: .78rem; font-weight: 800; color: #dfe6ee;
  background: linear-gradient(90deg, rgba(255, 255, 255, .08), rgba(255, 255, 255, .02)); padding: 4px 10px; }
.ry-win .board div em { font-style: normal; color: var(--ry-red); font-family: var(--ry-num); }
.ry-win .board .h { background: none; color: #9fb0c2; font-size: .64rem; letter-spacing: .14em; }

/* 대기 화면 */
.ry-lobby { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center;
  background: linear-gradient(180deg, rgba(5, 8, 12, .7), rgba(5, 8, 12, .2) 45%, rgba(5, 8, 12, .75)); transition: opacity .5s; }
.ry-lobby.off { opacity: 0; pointer-events: none; }
.ry-lobby .tag { font: 800 .7rem/1 var(--ry-num); letter-spacing: .45em; color: var(--ry-gold); }
.ry-lobby h3 { font: italic 900 clamp(1.7rem, 6vw, 3.2rem)/1.05 var(--ry-kr); color: #fff; letter-spacing: .02em; margin: 0;
  text-shadow: 0 0 30px rgba(255, 210, 63, .35), 0 4px 0 rgba(0, 0, 0, .55); }
.ry-lobby h3 span { color: var(--ry-gold); }
.ry-lobby .chips { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; }
.ry-lobby .chips span { font-size: .74rem; font-weight: 800; color: #fff; background: rgba(9, 13, 19, .72); border: 1px solid rgba(255, 255, 255, .16); padding: 5px 10px; transform: skewX(-10deg); }
.ry-lobby .chips span b { color: var(--ry-gold); font-family: var(--ry-num); }
.ry-lobby .ready { font-size: .78rem; color: #cfd8e3; font-weight: 700; animation: ryBlink 1s infinite alternate; }

.ry-loading { position: absolute; inset: 0; z-index: 10; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px;
  background: #121a12; color: #cfe3cf; font-weight: 700; }

/* 레터박스 (슬로모션) */
.ry-lbox { position: absolute; left: 0; right: 0; height: 0; background: #000; z-index: 2; transition: height .5s; pointer-events: none; }
.ry-lbox.t { top: 0; } .ry-lbox.b { bottom: 0; }
.ry-scene.slow .ry-lbox { height: 9%; }

/* 조작부 */
.ry-controls { display: flex; flex-direction: column; align-items: center; gap: 10px; }
.ry-controls [hidden] { display: none; }
.btn.ry-go { border: none; color: #1a1205; font-weight: 900; letter-spacing: .08em; padding: 14px 34px; font-size: 1.12rem;
  background: linear-gradient(135deg, #ffe066, #ffb020 55%, #ff7a2f); clip-path: polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%);
  box-shadow: 0 8px 24px rgba(255, 160, 30, .35); }
.btn.ry-go:hover:not(:disabled) { filter: brightness(1.08); background: linear-gradient(135deg, #ffe066, #ffb020 55%, #ff7a2f); }

/* 기록 */
.ry-log { list-style: none; margin: 0; padding: 10px 14px; max-height: 260px; overflow: auto; background: var(--panel, #1d2248);
  border: 1px solid var(--line, rgba(255,255,255,.1)); border-radius: var(--radius, 18px); font-size: .92rem; line-height: 1.5; }
.ry-log:empty::before { content: '📜 전투 기록이 여기에 쌓입니다'; color: var(--muted, #a3a8d6); }
.ry-log li { padding: 6px 0; border-bottom: 1px dashed var(--line, rgba(255,255,255,.1)); display: flex; gap: 8px; align-items: baseline; animation: pop .3s ease-out; }
.ry-log li:last-child { border-bottom: none; }
.ry-log .rk { flex: none; font: 800 .72rem/1.5 var(--ry-num); background: var(--ry-red); color: #fff; padding: 0 6px; border-radius: 3px; min-width: 40px; text-align: center; }
.ry-log .rk.f { background: rgba(255, 255, 255, .12); color: #cfd6df; }
.ry-log .rk.z { background: #2f6bff; }
.ry-log .rk.w { background: var(--ry-gold); color: #111; }

@media (max-width: 600px) {
  .ry-compass, .ry-spec, .ry-stat.kl { display: none; }
  .ry-phase { left: 8px; top: 8px; min-width: 0; max-width: 50%; }
  .ry-phase-t { font-size: 1rem; }
  .ry-stats { right: 8px; top: 8px; }
  .ry-stat { padding: 3px 10px 3px 12px; }
  .ry-stat b { font-size: 1.05rem; }
  .ry-feed { top: 40px; right: 8px; max-width: 58%; }
  .ry-feed li { font-size: .68rem; padding: 2px 8px 2px 18px; }
  .ry-feed li:nth-child(n+5) { display: none; }
  .ry-feed li .k, .ry-feed li .v { max-width: 6em; }
  .ry-mini { left: 8px; right: auto; top: auto; bottom: 74px; width: 76px; }
  .ry-cap { left: 8px; right: 8px; bottom: 8px; }
  .ry-cap-icon { min-width: 40px; font-size: 1.15rem; }
  .ry-vs { top: 92px; }
  .ry-vs .side { width: 120px; }
  .ry-toast { top: 58%; }
  .ry-toast .rk { font-size: 1.7rem; }
}
`;

export function injectStyle() {
  if (document.getElementById('ry-style')) return;
  const s = document.createElement('style');
  s.id = 'ry-style';
  s.textContent = CSS;
  document.head.appendChild(s);
}
