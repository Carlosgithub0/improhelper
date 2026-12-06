import { PROGRESSIONS } from '../content/library';
import { STYLE_IDS, type StyleId } from '../content/styles';
import { isBuilt } from '../engine/styles';
import { scaleFor } from '../engine/harmony';
import { Player, type Position } from '../engine/player';
import type { Part } from '../engine/types';
import { KEY_STEPS, NO_KEY_PLAN, parseKeyList, type KeyStep } from '../engine/keyPlan';
import { KEY_TONICS, keyName, parseKey, type Key } from '../theory/keys';
import { noteName, pitchClass } from '../theory/notes';
import { KeyStrip } from './keyStrip';
import { LeadSheet, prettySymbol } from './leadSheet';

/** Practice screen: the whole form as a lead sheet, a one-line status strip, and the controls panel. */
export function mountPractice(root: HTMLElement): void {
  const player = new Player();
  document.addEventListener('visibilitychange', () => player.handleVisibility());

  root.innerHTML = `
    <main class="practice">
      <section class="stage">
        <header class="strip">
          <div class="now-chord"><b id="chord">–</b> <span id="scale"></span></div>
          <div class="next">next <b id="next">–</b></div>
          <div class="pos" id="pos">–</div>
          <div class="beats" id="beats"></div>
          <div class="keychange" id="keychange"></div>
          <div class="status" id="status"></div>
          <button id="scalesBtn" class="ghost" title="Show scales">Scales</button>
          <button id="keysBtn" class="ghost" title="Show keyboard">Keys</button>
          <button id="panelBtn" class="ghost" title="Show or hide controls">☰</button>
        </header>
        <div class="sheet" id="sheet"></div>
        <div class="keys" id="keys"></div>
      </section>
      <section class="controls" id="controls">
        <label>Progression <select id="chart"></select></label>
        <label>Style <select id="style"></select></label>
        <label>Key <select id="key"></select></label>
        <label>Change key
          <select id="every">
            <option value="0">Never</option>
            <option value="1">After every chorus</option>
            <option value="2">Every 2 choruses</option>
            <option value="4">Every 4 choruses</option>
            <option value="n">Every … choruses</option>
          </select>
          <input id="everyN" type="number" min="1" max="99" value="3" hidden>
        </label>
        <label id="stepRow" hidden>Move by
          <select id="step">${KEY_STEPS.map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}</select>
          <input id="customKeys" type="text" placeholder="Keys, e.g. C Eb Gb A" hidden>
        </label>
        <label>Tempo <span id="tempoVal"></span><input id="tempo" type="range" min="40" max="320" step="2"></label>
        <label>Drums <input data-part="drums" type="range" min="0" max="1" step="0.01"></label>
        <label>Bass <input data-part="bass" type="range" min="0" max="1" step="0.01"></label>
        <label>Harmony <input data-part="harmony" type="range" min="0" max="1" step="0.01"></label>
      </section>
      <button id="play" class="play">Play</button>
    </main>`;

  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const chartSel = $<HTMLSelectElement>('chart');
  const styleSel = $<HTMLSelectElement>('style');
  const keySel = $<HTMLSelectElement>('key');
  const tempo = $<HTMLInputElement>('tempo');
  const playBtn = $<HTMLButtonElement>('play');
  const sheet = new LeadSheet($('sheet'));
  const keys = new KeyStrip($('keys'));

  chartSel.innerHTML = PROGRESSIONS.map((c) => `<option value="${c.id}">${c.title}</option>`).join('');
  const chartById = (id: string) => PROGRESSIONS.find((c) => c.id === id)!;

  function loadChart(id: string) {
    const chart = chartById(id);
    player.setChart(chart);
    const label = (s: StyleId) => `${s}${isBuilt(s) ? '' : ' (basic)'}`;
    const others = STYLE_IDS.filter((s) => !chart.styles.includes(s));
    styleSel.innerHTML =
      chart.styles.map((s) => `<option value="${s}">${label(s)}</option>`).join('') +
      `<option disabled>──────</option>` +
      others.map((s) => `<option value="${s}">${label(s)}</option>`).join('');
    void player.setStyle(chart.styles[0]!);
    const tonics = KEY_TONICS[chart.key.mode];
    keySel.innerHTML = tonics.map((t) => `<option value="${t}">${keyName({ tonic: parseKey(t).tonic, mode: chart.key.mode }, true)}</option>`).join('');
    keySel.value = tonics.find((t) => noteName(parseKey(t).tonic) === noteName(chart.key.tonic)) ?? tonics[0]!;
    setTempo(chart.tempo);
    showIdle();
  }

  function setTempo(v: number) {
    tempo.value = String(v);
    player.tempo = v;
    $('tempoVal').textContent = `${v}`;
  }

  function showStrip(cc: Position['chord'], next: Position['next']) {
    $('chord').textContent = cc ? prettySymbol(cc.symbol) : '–';
    const s = cc?.chord ? scaleFor(cc, player.chart!.key) : null;
    $('scale').textContent = s && cc?.chord ? `${noteName(cc.chord.root, true)} ${s.name}` : '';
    $('next').textContent = next ? prettySymbol(next.symbol) : '–';
    keys.update(cc, player.chart!.key);
  }

  function showIdle() {
    const chart = player.chart!;
    sheet.render(chart);
    sheet.update(null);
    showStrip(chart.bars[0]!.chords[0]!, chart.bars[1]?.chords[0] ?? null);
    $('pos').textContent = `${keyName(chart.key, true)} · ${chart.time.beats}/${chart.time.unit} · ${chart.bars.length} bars`;
    $('beats').innerHTML = '';
    $('keychange').textContent = '';
  }

  player.onPosition = (p) => {
    if (sheet.rendered !== p.chart) sheet.render(p.chart);
    sheet.update(p);
    if (p.countIn) {
      $('chord').textContent = `${p.beat + 1}`;
      $('scale').textContent = 'count-in';
      $('next').textContent = p.next ? prettySymbol(p.next.symbol) : '–';
    } else showStrip(p.chord, p.next);
    $('pos').textContent = p.countIn ? '' : `${keyName(p.chart.key, true)} · chorus ${p.chorus + 1} · bar ${p.bar + 1}`;
    $('beats').innerHTML = Array.from({ length: p.chart.time.beats }, (_, i) => `<i class="${i === p.beat ? 'on' : ''}"></i>`).join('');
    showKeyChange(p);
    syncKeySelect(p.chart.key);
  };

  function showKeyChange(p: Position) {
    const el = $('keychange');
    if (!p.nextKey || p.keyChangeIn === null) {
      el.textContent = '';
      el.className = 'keychange';
      return;
    }
    const k = keyName(p.nextKey, true);
    el.textContent = p.keyChangeIn === 1 ? `→ ${k} next chorus` : `→ ${k} in ${p.keyChangeIn} choruses`;
    const soon = p.keyChangeIn === 1 && !p.countIn && p.bar >= p.chart.bars.length - 2;
    el.className = `keychange${p.keyChangeIn === 1 ? ' next' : ''}${soon ? ' soon' : ''}`;
  }

  function syncKeySelect(key: Key) {
    const t = KEY_TONICS[key.mode].find((x) => pitchClass(parseKey(x).tonic) === pitchClass(key.tonic));
    if (t && keySel.value !== t) keySel.value = t;
  }
  player.onStatus = (s, detail) => {
    playBtn.textContent = s === 'stopped' ? 'Play' : s === 'loading' ? 'Loading…' : 'Stop';
    playBtn.classList.toggle('active', s !== 'stopped');
    $('status').textContent = detail ?? '';
    if (s === 'stopped') showIdle();
  };

  chartSel.onchange = () => {
    player.stop();
    loadChart(chartSel.value);
    applyKeyPlan();
  };
  styleSel.onchange = () => void player.setStyle(styleSel.value as StyleId);
  keySel.onchange = () => {
    player.setKey({ tonic: parseKey(keySel.value).tonic, mode: chartById(chartSel.value).key.mode });
    if (player.status === 'stopped') showIdle();
  };
  tempo.oninput = () => setTempo(Number(tempo.value));
  root.querySelectorAll<HTMLInputElement>('input[data-part]').forEach((input) => {
    const part = input.dataset.part as Part;
    input.value = String(player.getVolume(part));
    input.oninput = () => player.setVolume(part, Number(input.value));
  });
  playBtn.onclick = () => (player.status === 'stopped' ? void player.play() : player.stop());
  $('panelBtn').onclick = () => root.querySelector('.practice')!.classList.toggle('panel-hidden');
  let keysShown = true;
  $('keysBtn').onclick = () => {
    keysShown = !keysShown;
    keys.setVisible(keysShown);
    $('keysBtn').classList.toggle('off', !keysShown);
  };
  $('scalesBtn').onclick = () => {
    sheet.showScales = !sheet.showScales;
    $('scalesBtn').classList.toggle('off', !sheet.showScales);
    if (sheet.rendered) $('sheet').classList.toggle('no-scales', !sheet.showScales);
  };

  // Key practice plan: when to change key and how.
  const everySel = $<HTMLSelectElement>('every');
  const everyN = $<HTMLInputElement>('everyN');
  const stepSel = $<HTMLSelectElement>('step');
  const customKeys = $<HTMLInputElement>('customKeys');
  function applyKeyPlan() {
    const n = everySel.value === 'n' ? Math.max(1, Number(everyN.value) || 1) : Number(everySel.value);
    everyN.hidden = everySel.value !== 'n';
    $('stepRow').hidden = n === 0;
    const step = stepSel.value as KeyStep;
    customKeys.hidden = step !== 'custom';
    const mode = chartById(chartSel.value).key.mode;
    const { keys: custom, bad } = parseKeyList(customKeys.value, mode);
    customKeys.classList.toggle('invalid', bad.length > 0);
    player.setKeyPlan(n === 0 ? NO_KEY_PLAN : { every: n, step, custom });
  }
  for (const el of [everySel, everyN, stepSel, customKeys]) el.oninput = el.onchange = applyKeyPlan;

  loadChart(PROGRESSIONS[0]!.id);
  applyKeyPlan();
}
