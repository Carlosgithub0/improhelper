import { PROGRESSIONS } from '../content/library';
import { STYLE_IDS, type StyleId } from '../content/styles';
import { isBuilt } from '../engine/styles';
import { scaleFor } from '../engine/harmony';
import { Player, type Position } from '../engine/player';
import type { Part } from '../engine/types';
import { KEY_TONICS, keyName, parseKey } from '../theory/keys';
import { noteName } from '../theory/notes';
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
          <div class="status" id="status"></div>
          <button id="scalesBtn" class="ghost" title="Show scales">Scales</button>
          <button id="panelBtn" class="ghost" title="Show or hide controls">☰</button>
        </header>
        <div class="sheet" id="sheet"></div>
      </section>
      <section class="controls" id="controls">
        <label>Progression <select id="chart"></select></label>
        <label>Style <select id="style"></select></label>
        <label>Key <select id="key"></select></label>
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
  }

  function showIdle() {
    const chart = player.chart!;
    sheet.render(chart);
    sheet.update(null);
    showStrip(chart.bars[0]!.chords[0]!, chart.bars[1]?.chords[0] ?? null);
    $('pos').textContent = `${keyName(chart.key, true)} · ${chart.time.beats}/${chart.time.unit} · ${chart.bars.length} bars`;
    $('beats').innerHTML = '';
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
  };
  player.onStatus = (s, detail) => {
    playBtn.textContent = s === 'stopped' ? 'Play' : s === 'loading' ? 'Loading…' : 'Stop';
    playBtn.classList.toggle('active', s !== 'stopped');
    $('status').textContent = detail ?? '';
    if (s === 'stopped') showIdle();
  };

  chartSel.onchange = () => {
    player.stop();
    loadChart(chartSel.value);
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
  $('scalesBtn').onclick = () => {
    sheet.showScales = !sheet.showScales;
    $('scalesBtn').classList.toggle('off', !sheet.showScales);
    if (sheet.rendered) $('sheet').classList.toggle('no-scales', !sheet.showScales);
  };

  loadChart(PROGRESSIONS[0]!.id);
}
