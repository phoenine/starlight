import type { LocalPlayback } from '../character/LocalPlayback';
import type { PackId, Rig } from '../wardrobe/LocalWardrobe';
import { packs, type Clip } from '../data/localMotions';

const ids = Object.keys(packs) as PackId[];
const PACK_RATES = [0.25, 0.5, 1, 1.5, 2] as const;

export class LocalMotionPanel {
  readonly el = document.createElement('div');
  private id: PackId = 'PlayerAct';
  private track?: Rig;
  private revision = 0;
  private player: LocalPlayback;
  private selected?: Clip;

  constructor(
    player: LocalPlayback,
    private load: (id: PackId) => Promise<Rig>,
    private prepare: () => void
  ) {
    this.player = player;
    player.onChange = () => this.sync();
    this.el.className = 'local-motion';
    this.el.innerHTML = `
      <div class="pack-pills">${ids.map(id =>
        `<button class="choice-pill" data-pack="${id}">${packs[id].label}</button>`
      ).join('')}</div>
      <div class="motion-load-msg" data-info hidden></div>
      <div data-tools hidden>
        <div data-groups class="motion-groups"></div>
        <div data-clips class="motion-clips"></div>
        <div class="motion-player">
          <div class="motion-player-head">
            <span class="motion-player-title">
              <span class="action-status-dot" data-dot></span>
              <span data-status>点击上方动作开始预览</span>
            </span>
            <button class="motion-text-btn" data-stop disabled>恢复站姿</button>
          </div>
          <input type="range" class="sky-slider motion-scrubber" aria-label="动作进度" hidden>
          <div class="motion-controls">
            <button class="motion-primary-btn" data-play disabled>▶ 播放</button>
            <button class="motion-toggle-btn" data-loop aria-pressed="false">单次</button>
          </div>
          <div class="speed-row">
            <span class="speed-label">速度</span>
            <div class="speed-pills" role="group" aria-label="播放速度">
              ${PACK_RATES.map(rate =>
                `<button class="speed-pill ${rate === 1 ? 'active' : ''}" data-rate="${rate}">${rate}x</button>`
              ).join('')}
            </div>
          </div>
        </div>
      </div>`;

    this.el.querySelectorAll<HTMLButtonElement>('[data-pack]').forEach(btn =>
      btn.onclick = () => void this.open(btn.dataset.pack as PackId));

    this.slider.oninput = () => {
      if (!this.selected) return;
      const frame = this.slider.valueAsNumber;
      this.activate(false);
      player.seek(frame);
    };

    this.get('button[data-play]').onclick = () => {
      if (!this.selected) return;
      if (player.active) player.toggle();
      else this.activate(true);
    };

    this.get('[data-stop]').onclick = () => player.stop();

    const loopBtn = this.get<HTMLButtonElement>('[data-loop]');
    loopBtn.onclick = () => {
      player.loop = !player.loop;
      this.syncLoop();
    };

    this.el.querySelectorAll<HTMLButtonElement>('[data-rate]').forEach(btn => {
      btn.onclick = () => {
        player.rate = Number(btn.dataset.rate);
        this.syncRate();
      };
    });

    this.syncLoop();
    this.syncRate();
  }

  private get<T extends HTMLElement = HTMLElement>(selector: string) {
    return this.el.querySelector<T>(selector)!;
  }
  private get slider() { return this.get<HTMLInputElement>('input[type=range]'); }

  mount(parent: HTMLElement) {
    parent.append(this.el);
    if (!this.track) void this.open(this.id);
    else this.sync();
  }

  stop() { this.player.stop(); }

  private async open(id: PackId) {
    const revision = ++this.revision;
    this.player.stop();
    this.id = id;
    this.track = undefined;
    this.selected = undefined;
    this.el.querySelectorAll('[data-pack]').forEach(b =>
      b.classList.toggle('active', b.getAttribute('data-pack') === id));
    this.get('[data-tools]').hidden = true;
    const info = this.get('[data-info]');
    info.hidden = false;
    info.textContent = '动作包读取中…';
    try {
      const track = await this.load(id);
      if (revision !== this.revision) return;
      this.track = track;
      info.hidden = true;
      this.get('[data-tools]').hidden = false;
      this.renderGroups(id, track);
      this.sync();
    } catch {
      if (revision === this.revision) {
        info.hidden = false;
        info.textContent = '读取失败，请点击上方分类重试';
      }
    }
  }

  private renderGroups(id: PackId, track: Rig) {
    const bar = this.get('[data-groups]');
    const grid = this.get('[data-clips]');
    const groups = Object.entries(packs[id].groups);
    bar.replaceChildren();

    const show = (name: string, clips: Clip[]) => {
      bar.querySelectorAll('button').forEach(b =>
        b.setAttribute('aria-pressed', String(b.textContent === name)));
      grid.replaceChildren();
      for (const clip of clips) {
        const [label, start, end] = clip;
        if (start < track.first || end > track.last) continue;
        const btn = document.createElement('button');
        btn.textContent = label;
        btn.title = start === end ? `${label}（定格）` : label;
        btn.onclick = () => {
          if (this.player.active && this.selected?.[0] === label) {
            this.player.stop();
          } else {
            this.select(clip, true);
            this.get('.motion-player').scrollIntoView({ block: 'nearest' });
          }
        };
        grid.append(btn);
      }
      this.sync();
    };

    if (groups.length <= 1) {
      bar.hidden = true;
    } else {
      bar.hidden = false;
      for (const [name, clips] of groups) {
        const btn = document.createElement('button');
        btn.textContent = name;
        btn.onclick = () => show(name, clips);
        bar.append(btn);
      }
    }
    show(...groups[0]);
  }

  private select(clip: Clip, play: boolean) {
    this.selected = clip;
    const [, a, b] = clip;
    this.slider.min = String(a);
    this.slider.max = String(b);
    if (play) this.activate(true);
    else this.sync();
  }

  private activate(play: boolean) {
    if (!this.track || !this.selected || (!play && this.player.active)) return;
    this.prepare();
    this.player.select(this.track, this.selected[1], this.selected[2], play);
  }

  private syncLoop() {
    const btn = this.get<HTMLButtonElement>('[data-loop]');
    btn.setAttribute('aria-pressed', String(this.player.loop));
    btn.textContent = this.player.loop ? '循环中' : '单次';
  }

  private syncRate() {
    this.el.querySelectorAll<HTMLButtonElement>('[data-rate]').forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.rate) === this.player.rate);
    });
  }

  private sync() {
    const p = this.player;
    const dot = this.get('[data-dot]');
    const status = this.get('[data-status]');
    const playBtn = this.get<HTMLButtonElement>('[data-play]');
    const stopBtn = this.get<HTMLButtonElement>('[data-stop]');

    if (!this.track || !this.selected || !p.active) {
      dot.classList.remove('playing');
      status.textContent = '点击上方动作开始预览';
      this.slider.hidden = true;
      playBtn.disabled = !this.selected;
      playBtn.textContent = '▶ 播放';
      stopBtn.disabled = true;
      this.el.querySelectorAll('[data-clips] button').forEach(b => b.classList.remove('active'));
      return;
    }

    const [label, start, end] = this.selected;
    const isPose = start === end;
    const frame = p.frame;
    dot.classList.add('playing');
    status.textContent = isPose
      ? `${label} · 定格`
      : p.playing ? `${label} · 播放中` : `${label} · 已暂停`;

    this.slider.hidden = isPose;
    if (!isPose) {
      this.slider.min = String(start);
      this.slider.max = String(end);
      this.slider.valueAsNumber = frame;
    }

    playBtn.disabled = isPose;
    playBtn.textContent = isPose
      ? '定格中'
      : p.playing ? '⏸ 暂停' : frame === end ? '↻ 重播' : '▶ 播放';
    stopBtn.disabled = false;
    this.el.querySelectorAll('[data-clips] button').forEach(b =>
      b.classList.toggle('active', b.textContent === label));
  }
}
