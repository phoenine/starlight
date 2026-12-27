import { bodyZones, canDye, dyeHex, isCustomDye, otherZones, palette, type DyeColor, type ItemDyes } from '../wardrobe/Dyes';
import { displayName } from '../wardrobe/displayName';
import type { Item } from '../wardrobe/LocalWardrobe';

const INITIAL_DEPTH = 24;

export class DyePanel {
  private expanded = false;
  private item?: Item;
  private zones: number[] = [];
  private active = -1;
  private dyes: ItemDyes = {};
  private picker: HTMLInputElement;
  private hex: HTMLInputElement;
  private slider: HTMLInputElement;

  constructor(private el: HTMLElement, private change: (name: string, value: ItemDyes) => void) {
    el.innerHTML = `
      <div class="dye-header">
        <button class="dye-toggle" aria-controls="dye-controls" aria-expanded="false">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7">
            <path d="M12 2C9 6 5 10 5 14a7 7 0 0 0 14 0c0-4-4-8-7-12Z"/><path d="M8.5 14a3.5 3.5 0 0 0 3.5 3.5"/>
          </svg>
          <span>染色</span>
          <span class="dye-item"></span>
          <span class="dye-summary-dots" aria-hidden="true"></span>
          <i></i>
        </button>
        <button class="dye-reset" title="恢复这件单品的全部原色">还原</button>
      </div>
      <div id="dye-controls" hidden>
        <div class="dye-parts" role="group" aria-label="选择染色部位"></div>
        <div class="dye-editor" hidden>
          <div class="dye-palette" role="group" aria-label="染料颜色">
            ${Object.entries(palette).map(([name, hex]) =>
              `<button data-dye="${name}" title="${name}色" aria-label="${name}色" style="--dye:${hex}"><i></i></button>`
            ).join('')}
          </div>
          <div class="dye-custom">
            <label><input type="color" value="#b1c6ed" aria-label="自定义颜色">自定义</label>
            <input type="text" class="dye-hex" maxlength="7"
              aria-label="十六进制色值" title="输入六位色值实时生效，例如 #B1C6ED" spellcheck="false" autocomplete="off">
          </div>
          <div class="dye-slider">
            <span>浅</span><input type="range" min="0" max="100" step="1" aria-label="当前部位染色深浅">
            <span>深</span><output></output>
            <button class="dye-erase" title="还原当前部位原色">清除</button>
          </div>
        </div>
      </div>`;

    this.slider = el.querySelector('input[type=range]')!;
    this.picker = el.querySelector('input[type=color]')!;
    this.hex = el.querySelector('.dye-hex')!;

    el.querySelector<HTMLButtonElement>('.dye-toggle')!.onclick = () => {
      this.expanded = !this.expanded;
      if (this.expanded && this.active < 0 && this.zones.length) {
        this.active = this.zones[0];
      }
      this.refresh();
    };
    el.querySelector<HTMLButtonElement>('.dye-reset')!.onclick = () => {
      this.dyes = {};
      this.commit();
    };
    el.querySelector<HTMLButtonElement>('.dye-erase')!.onclick = () => {
      delete this.dyes[this.active];
      this.commit();
    };
    el.querySelectorAll<HTMLButtonElement>('[data-dye]').forEach(btn => {
      btn.onclick = () => this.setColor(btn.dataset.dye as DyeColor);
    });
    this.picker.oninput = this.picker.onchange = () => {
      if (isCustomDye(this.picker.value)) this.setColor(this.picker.value);
    };
    this.hex.oninput = () => {
      const normalized = '#' + this.hex.value.trim().replace(/^#/, '').toLowerCase();
      if (/^#[a-f0-9]{6}$/.test(normalized) && isCustomDye(normalized)) {
        this.setColor(normalized);
      }
    };
    this.slider.oninput = () => {
      const dye = this.dyes[this.active];
      if (!dye) return;
      this.dyes[this.active] = { ...dye, depth: this.slider.valueAsNumber };
      this.commit();
    };
  }

  show(item?: Item, dyes: ItemDyes = {}, zones: number[] = []) {
    this.el.hidden = !item || !canDye(item.type);
    this.zones = zones;
    if (item !== this.item || !zones.includes(this.active)) {
      this.active = this.expanded && zones.length ? zones[0] : -1;
    }
    this.item = item;
    if (this.el.hidden || !item) return;
    this.dyes = { ...dyes };
    this.el.querySelector('.dye-item')!.textContent = displayName(item).title;
    const group = this.el.querySelector('.dye-parts')!;
    group.replaceChildren();
    group.classList.toggle('three-columns', zones.length === 6 || zones.length === 3);
    const labels = item.type === 'body' ? bodyZones : otherZones;
    for (const id of zones) {
      const btn = document.createElement('button');
      btn.dataset.zone = String(id);
      btn.innerHTML = '<i></i>' + labels[id];
      btn.onclick = () => this.selectZone(id);
      group.append(btn);
    }
    this.refresh();
  }

  get target() {
    return !this.el.hidden && this.expanded ? this.item?.name : undefined;
  }

  selectZone(id: number) {
    this.active = id;
    if (!this.expanded) this.expanded = true;
    this.refresh();
  }

  private setColor(color: DyeColor) {
    if (this.active < 0) return;
    const depth = this.dyes[this.active]?.depth ?? INITIAL_DEPTH;
    this.dyes[this.active] = { color, depth };
    this.commit();
  }

  private commit() {
    this.change(this.item!.name, { ...this.dyes });
    this.refresh();
  }

  private refresh() {
    const active = this.dyes[this.active];
    this.el.querySelector('.dye-toggle')!.setAttribute('aria-expanded', String(this.expanded));
    this.el.querySelector<HTMLElement>('#dye-controls')!.hidden = !this.expanded;
    this.el.querySelector<HTMLElement>('.dye-editor')!.hidden = this.active < 0;
    this.el.querySelector<HTMLButtonElement>('.dye-reset')!.disabled = !Object.keys(this.dyes).length;
    this.el.querySelector<HTMLButtonElement>('.dye-erase')!.disabled = !active;

    // Render compact color dots in header when collapsed
    const summaryDots = this.el.querySelector('.dye-summary-dots')!;
    summaryDots.replaceChildren();
    for (const id of this.zones) {
      const d = this.dyes[id];
      if (!d) continue;
      const dot = document.createElement('span');
      dot.style.background = dyeHex(d.color);
      summaryDots.append(dot);
    }

    this.el.querySelectorAll<HTMLButtonElement>('[data-zone]').forEach(btn => {
      const key = Number(btn.dataset.zone);
      const dye = this.dyes[key];
      btn.setAttribute('aria-pressed', String(key === this.active));
      btn.title = dye ? (isCustomDye(dye.color) ? dye.color : dye.color + '色') + ' ' + dye.depth + '%' : '原色';
      btn.querySelector('i')!.style.background = dye ? dyeHex(dye.color) : '';
    });
    this.el.querySelectorAll<HTMLButtonElement>('[data-dye]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.dye === active?.color));
    });
    const custom = isCustomDye(active?.color);
    this.el.querySelector('.dye-custom')!.classList.toggle('selected', custom);
    if (active && isCustomDye(active.color)) this.picker.value = active.color;
    if (document.activeElement !== this.hex) {
      this.hex.value = this.picker.value.toUpperCase();
    }
    this.slider.disabled = !active;
    this.slider.value = String(active?.depth ?? INITIAL_DEPTH);
    this.slider.style.setProperty('--track', active ? dyeHex(active.color) : '#888594');
    this.el.querySelector('output')!.value = this.slider.value + '%';
  }
}
