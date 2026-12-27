import { DyePanel } from './DyePanel';
import type { LocalMotionPanel } from './LocalMotionPanel';
import { cleanDyes, type Dyes } from '../wardrobe/Dyes';
import { migrateLegacyLooks, type SavedLook } from '../wardrobe/migrateLegacyLooks';
import { displayName, normalizeSearch } from '../wardrobe/displayName';
import type { LightingMode } from '../scenes/Lighting';
import { EMOTES, GAITS, GAIT_CATEGORIES, HEIGHT_PRESETS, SCENES, STANCES } from '../data/catalog';
import { saveGait } from '../data/gaitPreference';
import type { CameraFocus, EmoteId, SceneId } from '../types/wardrobe';
import type { Look, loadWardrobe } from '../wardrobe/LocalWardrobe';
import type { PropMode } from '../wardrobe/PropBehavior';
import {
  FURNITURE_CATALOG,
  FURNITURE_CATEGORIES,
  FURNITURE_TINTS,
  type FurnitureCategory,
} from '../nest/FurnitureCatalog';
import type { NestEditorSnapshot, NestManager } from '../nest/NestManager';

type Slots = Awaited<ReturnType<typeof loadWardrobe>>['slots'];
const STORAGE_KEY = 'guangyu_local_looks_v2';
const escapeText = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export interface PropControlsState {
  hasProp: boolean;
  label: string;
  mode: PropMode;
  canHold: boolean;
  canPlace: boolean;
  hasSparkleBurst: boolean;
  sittable: boolean;
  placedCount: number;
  currentIsPlaced: boolean;
}

export interface WardrobeUICallbacks {
  localPanel: LocalMotionPanel;
  nestManager: NestManager;
  onNestEditChange: (editing: boolean) => void;
  onStateChange: (next: Look, options?: { sparkle?: boolean; focus?: CameraFocus; dressSlot?: string }) => void;
  zonesFor: (name: string) => number[];
  onDyes: (dyes: Dyes) => void;
  onCameraFocus: (focus: CameraFocus) => void;
  onLightChange: (mode: LightingMode) => void;
  onExposureChange: (value: number) => void;
  onBloomChange: (strength: number) => void;
  onPhotoModeChange: (enabled: boolean) => void;
  onPlayEmote: (emote: EmoteId) => void;
  onEmoteRateChange: (rate: number) => void;
  onJump: () => void;
  onSitToggle: () => void;
  onPropHoldToggle: () => void;
  onPropPlaceToggle: () => void;
  onPropSparkle: () => void;
  onPropClearAll: () => void;
  onResetPosition: () => void;
  onSnapshot: () => string;
}

const TAB_LABELS = [
  { id: 'wardrobe', label: '衣柜' },
  { id: 'character', label: '角色' },
  { id: 'actions', label: '动作' },
  { id: 'scene', label: '场景' },
  { id: 'presets', label: '方案' },
] as const;
type CategoryTab = typeof TAB_LABELS[number]['id'];
type CustomActionCat = 'all' | 'social' | 'emote' | 'dance';

const EMOTE_RATES = [0.5, 1, 1.5, 2] as const;

const labels: Record<string, string> = {
  body: '服装', mask: '面具', hair: '发型', hat: '帽子', horn: '头饰',
  face: '面饰', neck: '颈饰', wing: '斗篷', feet: '鞋子', prop: '道具',
};

export class WardrobeUI {
  private root: HTMLElement;
  private state: Look;
  private callbacks: WardrobeUICallbacks;

  private dyePanel!: DyePanel;
  private activeTab: CategoryTab = 'wardrobe';
  private slot = 'body';
  private search = '';
  private activeEmote: EmoteId = 'none';
  private localMode = true;
  private customActionCat: CustomActionCat = 'all';
  private emoteRate = 1;
  private activeCamera: CameraFocus = 'full';
  private lighting: LightingMode = 'auto';
  private exposure = 0.58;
  private bloomLevel: 'soft' | 'dreamy' | 'radiant' = 'dreamy';
  private panelCollapsed = false;
  private helpOpen = false;
  private savedLooks: SavedLook[] = [];
  private toastTimer = 0;
  private seatState: { available: boolean; sitting: boolean; label?: string; posture?: 'sit' | 'lie' } = {
    available: false,
    sitting: false,
  };
  private sitBtnEl?: HTMLButtonElement;
  private propState: PropControlsState = {
    hasProp: false,
    label: '',
    mode: 'back',
    canHold: false,
    canPlace: false,
    hasSparkleBurst: false,
    sittable: false,
    placedCount: 0,
    currentIsPlaced: false,
  };
  private propGroupEl?: HTMLElement;
  private propHoldBtnEl?: HTMLButtonElement;
  private propPlaceBtnEl?: HTMLButtonElement;
  private propSparkleBtnEl?: HTMLButtonElement;
  private propClearBtnEl?: HTMLButtonElement;
  private portalHintAction: (() => void) | null = null;
  private nestEditMode = false;
  private nestTab: 'catalog' | 'layouts' = 'catalog';
  private nestCat: 'all' | FurnitureCategory = 'all';
  private nestSnapshot: NestEditorSnapshot | null = null;

  // Persistent DOM anchors
  private sceneSubtitleEl!: HTMLElement;
  private tabStripEl!: HTMLElement;
  private panelBodyEl!: HTMLElement;
  private cameraDockEl!: HTMLElement;
  private photoBarEl!: HTMLElement;
  private nestEditBtnEl!: HTMLButtonElement;
  private nestEditBarEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private portalHintEl!: HTMLElement;
  private portalFlashEl!: HTMLElement;
  private togglePanelBtn!: HTMLButtonElement;
  private lastPortalHint: string | null = null;

  constructor(root: HTMLElement, initialState: Look, private slots: Slots, callbacks: WardrobeUICallbacks) {
    this.root = root;
    this.state = structuredClone(initialState);
    this.callbacks = callbacks;
    this.savedLooks = this.loadSavedLooks();

    this.mountLayout();
    this.renderAll();

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (document.body.classList.contains('photo-mode')) {
          this.togglePhotoMode(false);
        } else if (this.helpOpen) {
          this.helpOpen = false;
          this.renderCameraDock();
        }
      }
    });

    window.addEventListener('pointerdown', (e) => {
      if (this.helpOpen && !(e.target as HTMLElement).closest('.camera-dock')) {
        this.helpOpen = false;
        this.renderCameraDock();
      }
    });
  }

  private mountLayout(): void {
    this.root.innerHTML = `
      <div class="brand-badge">
        <div class="brand-star">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
            <path d="M12 1 L14.8 9.2 L23 12 L14.8 14.8 L12 23 L9.2 14.8 L1 12 L9.2 9.2 Z"/>
          </svg>
        </div>
        <div>
          <div class="brand-title">星光旅舍</div>
          <div class="brand-sub" id="scene-subtitle">遇境 · 暮色星海</div>
        </div>
      </div>

      <div class="top-actions">
        <button class="glass-btn accent" id="btn-nest-edit" title="自由摆放、旋转与配色小屋家具" hidden>🪑 布置小屋</button>
        <button class="glass-btn" id="btn-randomize" title="随机生成一套光之子穿搭">✦ 随机</button>
        <button class="glass-btn accent" id="btn-photo-mode" title="进入纯净拍照模式并导出高清图">📷 拍照</button>
        <button class="glass-btn icon-only" id="btn-toggle-panel" title="收起侧边栏" aria-label="收起或展开侧边栏">⟩</button>
      </div>

      <div class="camera-dock" id="camera-dock"></div>

      <aside class="studio-panel">
        <nav class="tab-strip" id="tab-strip"></nav>
        <div class="panel-body" id="panel-body"></div>
        <section class="dye-panel" aria-label="单品染色" hidden></section>
      </aside>

      <div class="nest-edit-bar" id="nest-edit-bar"></div>
      <div class="photo-bar" id="photo-bar"></div>
      <div class="portal-hint" id="portal-hint"></div>
      <div class="portal-flash" id="portal-flash"></div>
      <div class="sky-toast" id="sky-toast"></div>
    `;

    this.sceneSubtitleEl = this.root.querySelector('#scene-subtitle')!;
    this.tabStripEl = this.root.querySelector('#tab-strip')!;
    this.panelBodyEl = this.root.querySelector('#panel-body')!;
    this.dyePanel = new DyePanel(this.root.querySelector('.dye-panel')!, (name, pair) => {
      const dyes = this.state.dyes ??= {};
      if (Object.keys(pair).length) dyes[name] = pair;
      else delete dyes[name];
      this.callbacks.onDyes(dyes);
    });
    this.cameraDockEl = this.root.querySelector('#camera-dock')!;
    this.photoBarEl = this.root.querySelector('#photo-bar')!;
    this.nestEditBtnEl = this.root.querySelector('#btn-nest-edit')!;
    this.nestEditBarEl = this.root.querySelector('#nest-edit-bar')!;
    this.portalHintEl = this.root.querySelector('#portal-hint')!;
    this.portalFlashEl = this.root.querySelector('#portal-flash')!;
    this.toastEl = this.root.querySelector('#sky-toast')!;
    this.togglePanelBtn = this.root.querySelector('#btn-toggle-panel')!;

    this.nestEditBtnEl.addEventListener('click', () => this.toggleNestEdit(!this.nestEditMode));
    this.root.querySelector('#btn-randomize')!.addEventListener('click', () => this.randomizeLook());
    this.root.querySelector('#btn-photo-mode')!.addEventListener('click', () => this.togglePhotoMode(true));
    this.togglePanelBtn.addEventListener('click', () => this.togglePanel());
    this.portalHintEl.addEventListener('click', () => this.portalHintAction?.());
  }

  private toggleNestEdit(enable: boolean): void {
    if (enable && this.state.scene !== 'nest') return;
    if (enable && this.panelCollapsed) {
      this.togglePanel();
    }
    this.callbacks.nestManager.setEditMode(enable);
  }

  public syncNestEditor(snapshot: NestEditorSnapshot): void {
    const modeChanged = this.nestEditMode !== snapshot.editMode;
    this.nestEditMode = snapshot.editMode;
    this.nestSnapshot = snapshot;
    document.body.classList.toggle('nest-edit-mode', this.nestEditMode);

    if (modeChanged) {
      this.callbacks.onNestEditChange(this.nestEditMode);
      if (this.nestEditMode) {
        this.callbacks.localPanel.stop();
        this.dyePanel.show();
        this.showToast('已进入小屋布置模式 · 点选家具放置，按 R 旋转，Esc 完成');
      }
      this.renderAll();
    } else if (this.nestEditMode) {
      this.renderNestPanel();
      this.renderNestEditBar();
    }
  }

  private togglePanel(): void {
    this.panelCollapsed = !this.panelCollapsed;
    document.body.classList.toggle('panel-collapsed', this.panelCollapsed);
    this.togglePanelBtn.textContent = this.panelCollapsed ? '⟨' : '⟩';
    this.togglePanelBtn.title = this.panelCollapsed ? '展开侧边栏' : '收起侧边栏';
  }

  public setActiveEmote(emote: EmoteId): void {
    if (this.activeEmote === emote) return;
    this.activeEmote = emote;
    if (this.activeTab === 'actions' && !this.localMode) {
      this.renderActionsTab();
    }
  }

  public setPortalHint(text: string | null, onClick: (() => void) | null = null): void {
    this.portalHintAction = onClick;
    this.portalHintEl.classList.toggle('clickable', !!onClick);
    if (this.lastPortalHint === text) return;
    this.lastPortalHint = text;
    if (text) {
      this.portalHintEl.textContent = text;
      this.portalHintEl.classList.add('show');
    } else {
      this.portalHintEl.classList.remove('show');
    }
  }

  public setSeatState(available: boolean, sitting: boolean, label?: string, posture?: 'sit' | 'lie'): void {
    if (
      this.seatState.available === available &&
      this.seatState.sitting === sitting &&
      this.seatState.label === label &&
      this.seatState.posture === posture
    ) return;
    this.seatState = { available, sitting, label, posture };
    if (!this.sitBtnEl) return;
    const show = available || sitting;
    this.sitBtnEl.hidden = !show;
    this.sitBtnEl.classList.toggle('active', sitting);
    const enterLabel = posture === 'lie' ? '躺下' : '坐下';
    this.sitBtnEl.textContent = sitting ? '起身' : enterLabel;
    this.sitBtnEl.title = sitting
      ? `离开「${label ?? '座位'}」（按 E / Space 或移动方向键）`
      : `${enterLabel}「${label ?? '座位'}」（快捷键 E）`;
  }

  public setPropControls(next: PropControlsState): void {
    this.propState = next;
    if (!this.propGroupEl) return;
    this.propGroupEl.hidden = !next.hasProp && next.placedCount === 0;
    if (this.propHoldBtnEl) {
      this.propHoldBtnEl.hidden = !next.hasProp || !next.canHold;
      this.propHoldBtnEl.classList.toggle('active', next.mode === 'hand');
      this.propHoldBtnEl.textContent = next.mode === 'hand' ? '收回背上' : '拿在手上';
      this.propHoldBtnEl.title = next.mode === 'hand'
        ? `将「${next.label}」收回背上（快捷键 Q）`
        : `将「${next.label}」拿到手上（快捷键 Q）`;
    }
    if (this.propPlaceBtnEl) {
      this.propPlaceBtnEl.hidden = !next.hasProp || !next.canPlace;
      this.propPlaceBtnEl.classList.toggle('active', next.currentIsPlaced);
      this.propPlaceBtnEl.textContent = next.currentIsPlaced ? '收回道具' : '放到地上';
      this.propPlaceBtnEl.title = next.currentIsPlaced
        ? `收回地上的「${next.label}」（快捷键 F）`
        : next.sittable
          ? `将「${next.label}」放到地上，靠近按 E 可落座（快捷键 F）`
          : `将「${next.label}」放到身前地面（快捷键 F）`;
    }
    if (this.propSparkleBtnEl) {
      this.propSparkleBtnEl.hidden = !(next.mode === 'hand' && next.hasSparkleBurst);
    }
    if (this.propClearBtnEl) {
      this.propClearBtnEl.hidden = !(next.placedCount > 0 && !next.currentIsPlaced);
      this.propClearBtnEl.textContent = `收起摆放(${next.placedCount})`;
    }
  }

  public setPortalFlash(active: boolean): void {
    this.portalFlashEl.classList.toggle('active', active);
  }

  public setSceneExternal(scene: SceneId, toastText?: string): void {
    this.state = { ...this.state, scene };
    this.renderAll();
    if (toastText) {
      this.showToast(toastText);
    }
  }

  private renderAll(): void {
    const activeScene = SCENES.find((s) => s.id === this.state.scene);
    this.sceneSubtitleEl.textContent = activeScene ? activeScene.name : '遇境';
    this.nestEditBtnEl.hidden = this.state.scene !== 'nest';
    this.nestEditBtnEl.textContent = this.nestEditMode ? '✓ 完成布置' : '🪑 布置小屋';

    if (this.nestEditMode) {
      this.renderNestTabs();
      this.renderNestPanel();
      this.renderNestEditBar();
    } else {
      this.renderTabs();
      this.renderPanelBody();
      this.nestEditBarEl.innerHTML = '';
    }
    this.renderCameraDock();
    this.renderPhotoBar();
  }

  private renderNestTabs(): void {
    this.tabStripEl.classList.add('nest-strip');
    this.tabStripEl.innerHTML = `
      <button class="tab-btn ${this.nestTab === 'catalog' ? 'active' : ''}" data-ntab="catalog">🪑 家具库</button>
      <button class="tab-btn ${this.nestTab === 'layouts' ? 'active' : ''}" data-ntab="layouts">✦ 布局方案</button>
    `;
    this.tabStripEl.querySelectorAll<HTMLButtonElement>('[data-ntab]').forEach((btn) => {
      btn.onclick = () => {
        this.nestTab = btn.dataset.ntab as 'catalog' | 'layouts';
        this.panelBodyEl.scrollTop = 0;
        this.renderNestTabs();
        this.renderNestPanel();
      };
    });
  }

  private renderNestPanel(): void {
    const snap = this.nestSnapshot ?? this.callbacks.nestManager.getSnapshot();
    const mgr = this.callbacks.nestManager;
    this.dyePanel.show();

    if (this.nestTab === 'catalog') {
      const list = this.nestCat === 'all'
        ? FURNITURE_CATALOG
        : FURNITURE_CATALOG.filter((f) => f.category === this.nestCat);

      this.panelBodyEl.innerHTML = `
        <div class="nest-cat-pills">
          ${FURNITURE_CATEGORIES.map(
            (c) =>
              `<button class="choice-pill ${c.id === this.nestCat ? 'active' : ''}" data-ncat="${c.id}">${c.label}</button>`
          ).join('')}
        </div>
        <div class="section-label">
          <span>点选家具放到小屋</span>
          <span class="section-value">已摆 ${snap.itemCount} 件</span>
        </div>
        <div class="card-grid nest-catalog-grid">
          ${list
            .map((item) => {
              const active = snap.placingAssetId === item.id;
              return `
                <button class="item-card nest-item-card ${active ? 'active' : ''}" data-asset="${item.id}">
                  <div class="card-top">
                    <span class="nest-item-icon">${item.icon}</span>
                    ${item.tag ? `<span class="item-tag">${item.tag}</span>` : ''}
                  </div>
                  <div class="item-name">${item.name}</div>
                </button>
              `;
            })
            .join('')}
        </div>
      `;

      this.panelBodyEl.querySelectorAll<HTMLButtonElement>('[data-ncat]').forEach((btn) => {
        btn.onclick = () => {
          this.nestCat = btn.dataset.ncat as 'all' | FurnitureCategory;
          this.renderNestPanel();
        };
      });

      this.panelBodyEl.querySelectorAll<HTMLButtonElement>('[data-asset]').forEach((btn) => {
        btn.onclick = () => {
          const id = btn.dataset.asset!;
          if (snap.placingAssetId === id) mgr.cancelActiveTool();
          else mgr.startPlacing(id);
        };
      });
      return;
    }

    // Layouts & presets sub-tab
    this.panelBodyEl.innerHTML = `
      <div class="save-bar">
        <input class="save-input" id="nest-preset-input" type="text" maxlength="18" placeholder="保存当前小屋布局..." />
        <button class="glass-btn accent" id="btn-nest-save">保存</button>
      </div>

      <div class="nest-quick-actions">
        <button class="choice-pill" id="btn-nest-default">恢复默认样板间</button>
        <button class="choice-pill danger" id="btn-nest-clear">清空全部</button>
      </div>

      <div class="section-label section-divider">
        <span>已存小屋方案</span>
        <span class="section-value">${snap.presets.length} 套</span>
      </div>
      ${snap.presets.length ? `
        <div class="card-grid single-col">
          ${snap.presets
            .map(
              (p) => `
            <div class="item-card preset-card" data-npreset="${p.id}">
              <div class="preset-row">
                <div style="min-width:0;">
                  <div class="item-name">${escapeText(p.name)}</div>
                  <div class="item-sub" style="margin-top:3px;">共 ${p.count} 件家具 · 点击套用</div>
                </div>
                <button class="delete-btn" data-ndel="${p.id}" title="删除此布局方案">删除</button>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      ` : `<div class="empty-hint">调整好家具后，可在上方起个名字保存为多套小屋布局随时切换。</div>`}
    `;

    const input = this.panelBodyEl.querySelector<HTMLInputElement>('#nest-preset-input')!;
    const doSave = () => {
      mgr.savePreset(input.value);
      input.value = '';
    };
    this.panelBodyEl.querySelector('#btn-nest-save')!.addEventListener('click', doSave);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doSave();
    });
    this.panelBodyEl.querySelector('#btn-nest-default')!.addEventListener('click', () => mgr.resetDefaultLayout());
    this.panelBodyEl.querySelector('#btn-nest-clear')!.addEventListener('click', () => mgr.clearAllFurniture());

    this.panelBodyEl.querySelectorAll<HTMLElement>('[data-npreset]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('.delete-btn')) return;
        mgr.applyPreset(card.dataset.npreset!);
      });
    });
    this.panelBodyEl.querySelectorAll<HTMLButtonElement>('[data-ndel]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        mgr.deletePreset(btn.dataset.ndel!);
      });
    });
  }

  private renderNestEditBar(): void {
    const snap = this.nestSnapshot ?? this.callbacks.nestManager.getSnapshot();
    const mgr = this.callbacks.nestManager;

    let leftHtml = '';
    if (snap.placingAssetId || snap.movingUid) {
      const activeId = snap.placingAssetId ?? snap.selected?.assetId;
      const def = FURNITURE_CATALOG.find((f) => f.id === activeId);
      const isWall = def?.placement === 'wall';
      leftHtml = `
        <span class="nest-bar-label">${snap.movingUid ? '移动' : '放置'}：${def?.name ?? '家具'}</span>
        <span class="nest-bar-hint">${isWall ? '指向墙面点击放置' : '点击放置 · Alt 微调'}</span>
        ${isWall ? '' : '<button class="cam-pill" id="nb-rotate" title="旋转 45° (R)">↻ 旋转</button>'}
        <button class="cam-pill" id="nb-cancel">取消</button>
      `;
    } else if (snap.selected && snap.selectedDef) {
      const tintable = !!snap.selectedDef.defaultTint;
      const curTint = snap.selected.tint ?? snap.selectedDef.defaultTint;
      leftHtml = `
        <span class="nest-bar-label">${snap.selectedDef.icon} ${snap.selectedDef.name}</span>
        ${snap.selectedDef.placement === 'wall' ? '' : '<button class="cam-pill" id="nb-rotate" title="旋转 45° (R)">↻ 旋转</button>'}
        <button class="cam-pill" id="nb-move" title="移动位置 (M)">✥ 移动</button>
        <button class="cam-pill" id="nb-dup" title="再摆一件">⧉ 复制</button>
        ${tintable ? `
          <div class="photo-divider"></div>
          <div class="nest-tint-dots" role="group" aria-label="家具配色">
            ${FURNITURE_TINTS.map(
              (hex) =>
                `<button class="nest-tint-dot ${curTint === hex ? 'active' : ''}" data-ntint="${hex}" style="background:${hex}" title="切换配色"></button>`
            ).join('')}
          </div>
        ` : ''}
        <button class="cam-pill danger" id="nb-del" title="收回家具 (Delete)">收回</button>
      `;
    } else {
      leftHtml = `<span class="nest-bar-hint">点击小屋内家具可选中调整，或在右侧家具库点选新家具摆放</span>`;
    }

    this.nestEditBarEl.innerHTML = `
      ${leftHtml}
      <div class="photo-divider"></div>
      <button class="cam-pill" id="nb-undo" ${snap.canUndo ? '' : 'disabled'} title="撤销 (Ctrl+Z)">↶</button>
      <button class="cam-pill" id="nb-redo" ${snap.canRedo ? '' : 'disabled'} title="重做 (Ctrl+Y)">↷</button>
      <button class="glass-btn accent" id="nb-done">✓ 完成</button>
    `;

    this.nestEditBarEl.querySelector('#nb-rotate')?.addEventListener('click', () => mgr.rotateActive());
    this.nestEditBarEl.querySelector('#nb-move')?.addEventListener('click', () => mgr.startMovingSelected());
    this.nestEditBarEl.querySelector('#nb-dup')?.addEventListener('click', () => mgr.duplicateSelected());
    this.nestEditBarEl.querySelector('#nb-del')?.addEventListener('click', () => mgr.deleteSelected());
    this.nestEditBarEl.querySelector('#nb-cancel')?.addEventListener('click', () => mgr.cancelActiveTool());
    this.nestEditBarEl.querySelector('#nb-undo')?.addEventListener('click', () => mgr.undo());
    this.nestEditBarEl.querySelector('#nb-redo')?.addEventListener('click', () => mgr.redo());
    this.nestEditBarEl.querySelector('#nb-done')?.addEventListener('click', () => mgr.setEditMode(false));
    this.nestEditBarEl.querySelectorAll<HTMLButtonElement>('[data-ntint]').forEach((btn) => {
      btn.onclick = () => mgr.tintSelected(btn.dataset.ntint!);
    });
  }

  private renderTabs(): void {
    this.tabStripEl.classList.remove('nest-strip');
    this.tabStripEl.innerHTML = TAB_LABELS.map(
      (t) =>
        `<button class="tab-btn ${t.id === this.activeTab ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`
    ).join('');

    this.tabStripEl.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.tab as CategoryTab;
        this.activeTab = nextTab;

        this.activeCamera = nextTab === 'scene' ? 'wide' : nextTab === 'wardrobe' ? this.slotFocus() : 'full';
        this.callbacks.onCameraFocus(this.activeCamera);
        this.panelBodyEl.scrollTop = 0;
        this.renderAll();
      });
    });
  }

  private renderPanelBody(): void {
    if (this.activeTab !== 'actions') this.callbacks.localPanel.stop();
    if (this.activeTab !== 'wardrobe') this.dyePanel.show();
    switch (this.activeTab) {
      case 'character':
        this.renderCharacterTab();
        break;
      case 'actions':
        this.renderActionsTab();
        break;
      case 'wardrobe':
        this.renderWardrobe();
        break;
      case 'scene':
        this.renderSceneTab();
        break;
      case 'presets':
        this.renderPresetsTab();
        break;
    }
  }

  private slotFocus(): CameraFocus {
    if (['hair', 'hat', 'horn', 'mask', 'face'].includes(this.slot)) return 'head';
    return ['wing', 'prop'].includes(this.slot) ? 'back' : 'full';
  }

  public restoreOutfit(worn: Look['worn']) {
    this.state.worn = { ...worn };
    this.renderAll();
    this.showToast('部件载入失败，已恢复上一次穿搭');
  }

  public refreshDyes() {
    if (this.activeTab !== 'wardrobe') return;
    const id = this.state.worn[this.slot];
    const item = this.slots.find(s => s.key === this.slot)?.items.find(i => i.name === id);
    this.dyePanel.show(item, this.state.dyes?.[id], this.callbacks.zonesFor(id));
  }

  public selectDyeZoneAt(pick: (id: string) => number) {
    const target = this.dyePanel.target;
    if (!target || document.body.classList.contains('photo-mode')) return;
    const zone = pick(target);
    if (zone >= 0) this.dyePanel.selectZone(zone);
  }

  private renderWardrobe() {
    const current = this.slots.find(s => s.key === this.slot)!;
    this.panelBodyEl.innerHTML = `
      <div class="slot-list">${this.slots.map(s =>
        `<button data-slot="${s.key}" class="choice-pill ${this.slot === s.key ? 'active' : ''}">${labels[s.key]}</button>`
      ).join('')}</div>
      <div class="closet-tools">
        <input type="search" class="save-input" placeholder="搜索${labels[this.slot]}..." aria-label="搜索单品">
        <span class="section-value" id="count"></span>
        ${this.slot !== 'body' ? '<button class="choice-pill" id="remove">卸下</button>' : ''}
      </div>
      <div class="clothes-grid"></div>`;
    const input = this.panelBodyEl.querySelector('input')!;
    const grid = this.panelBodyEl.querySelector<HTMLElement>('.clothes-grid')!;
    this.refreshDyes();
    const entries = current.items.map(item => ({ item, ...displayName(item) }));
    const render = () => {
      const words = normalizeSearch(this.search).split(/\s+/);
      const list = entries.filter(entry => words.every(word => entry.search.includes(word)));
      this.panelBodyEl.querySelector('#count')!.textContent = list.length + ' 件';
      grid.replaceChildren();
      for (const { item, title, kind, tooltip } of list) {
        const btn = document.createElement('button');
        btn.className = 'item-card';
        btn.title = tooltip;
        btn.dataset.nameKind = kind;
        btn.setAttribute('aria-label', kind === 'description' ? title + '（描述名）' : title);
        btn.setAttribute('aria-pressed', String(this.state.worn[this.slot] === item.name));
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.alt = '';
        const icon = item.iconFile || (item.icon && item.icon + '_100.png');
        if (icon) img.src = '/wardrobe/icons/' + encodeURIComponent(icon);
        else img.hidden = true;
        img.onerror = () => img.hidden = true;
        const label = document.createElement('span');
        label.textContent = title;
        btn.append(img, label);
        btn.onclick = () => {
          grid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
          btn.setAttribute('aria-pressed', 'true');
          this.state.worn[this.slot] = item.name;
          this.refreshDyes();
          this.callbacks.onStateChange(structuredClone(this.state), { sparkle: true, dressSlot: this.slot });
        };
        grid.append(btn);
      }
      if (!list.length) grid.textContent = '没有匹配的单品';
    };
    input.value = this.search;
    input.oninput = () => { this.search = input.value; render(); };
    this.panelBodyEl.querySelector('#remove')?.addEventListener('click', () => {
      delete this.state.worn[this.slot];
      this.refreshDyes();
      this.callbacks.onStateChange(structuredClone(this.state), { sparkle: true, dressSlot: this.slot });
      render();
    });
    this.panelBodyEl.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach(btn => {
      btn.onclick = () => {
        this.slot = btn.dataset.slot!;
        this.search = '';
        this.activeCamera = this.slotFocus();
        this.callbacks.onCameraFocus(this.activeCamera);
        this.renderCameraDock();
        this.renderWardrobe();
        this.panelBodyEl.scrollTop = 0;
      };
    });
    render();
  }

  private renderCharacterTab(): void {
    const heightLabel = `${Math.round(this.state.height * 100)}%`;
    const activeGait = GAITS.find(g => g.id === this.state.gait) ?? GAITS[0];
    this.panelBodyEl.innerHTML = `
      <div class="section-label">
        <span>身高体型</span>
        <span class="section-value" id="height-val">${heightLabel}</span>
      </div>
      <div class="pill-row" id="height-pills">
        ${HEIGHT_PRESETS.map(
          (p) =>
            `<button class="choice-pill ${Math.abs(this.state.height - p.value) < 0.03 ? 'active' : ''}" data-h="${p.value}" title="${p.desc}">${p.label}</button>`
        ).join('')}
      </div>
      <input type="range" class="sky-slider" id="height-slider" min="0.72" max="1.24" step="0.01" value="${this.state.height}" />

      <div class="section-label section-divider">
        <span>默认站姿</span>
      </div>
      <div class="pill-row" id="stance-pills">
        ${STANCES.map(
          (s) =>
            `<button class="choice-pill ${s.id === this.state.stance ? 'active' : ''}" data-stance="${s.id}" title="${s.subtitle}">${s.name}</button>`
        ).join('')}
      </div>

      <div class="section-label section-divider">
        <span>走路步态</span>
        <span class="section-value">全局 · ${activeGait.name}</span>
      </div>
      <div class="motion-groups" role="group" aria-label="步态分类">
        ${GAIT_CATEGORIES.map(category =>
          `<button data-gait-category="${category}">${category}</button>`
        ).join('')}
      </div>
      <div class="pill-row" id="gait-pills" role="group" aria-label="走路步态"></div>
      <div class="section-value">WASD 移动 · 按住 Shift 疾跑</div>
    `;

    this.panelBodyEl.querySelectorAll<HTMLButtonElement>('#height-pills .choice-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = parseFloat(btn.dataset.h!);
        this.updateState({ height: val }, { sparkle: false });
      });
    });

    const slider = this.panelBodyEl.querySelector<HTMLInputElement>('#height-slider')!;
    const valEl = this.panelBodyEl.querySelector<HTMLElement>('#height-val')!;
    slider.addEventListener('input', () => {
      const val = parseFloat(slider.value);
      valEl.textContent = `${Math.round(val * 100)}%`;
      this.state.height = val;
      this.callbacks.onStateChange(structuredClone(this.state), { sparkle: false });
    });
    slider.addEventListener('change', () => this.renderCharacterTab());

    this.panelBodyEl.querySelectorAll<HTMLButtonElement>('#stance-pills .choice-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeEmote = 'none';
        this.callbacks.onPlayEmote('none');
        this.updateState({ stance: btn.dataset.stance as Look['stance'] }, { sparkle: false });
      });
    });

    const categories = this.panelBodyEl.querySelectorAll<HTMLButtonElement>('[data-gait-category]');
    const grid = this.panelBodyEl.querySelector<HTMLElement>('#gait-pills')!;
    const showCategory = (category: string) => {
      categories.forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.gaitCategory === category)));
      const choices = GAITS.filter(g => g.category === category);
      grid.classList.toggle('two-columns', choices.length === 4);
      grid.replaceChildren(...choices.map(g => {
        const btn = document.createElement('button');
        btn.className = 'choice-pill';
        btn.classList.toggle('active', g.id === activeGait.id);
        btn.setAttribute('aria-pressed', String(g.id === activeGait.id));
        btn.dataset.gait = g.id;
        btn.title = g.subtitle;
        btn.textContent = g.name;
        btn.onclick = () => {
          const saved = saveGait(g.id);
          this.updateState({ gait: g.id }, { sparkle: false });
          this.showToast(saved ? `所有角色已使用「${g.name}」` : `已切换为「${g.name}」，浏览器无法保存偏好`);
        };
        return btn;
      }));
    };
    categories.forEach(btn => btn.onclick = () => showCategory(btn.dataset.gaitCategory!));
    showCategory(activeGait.category);
  }

  private renderActionsTab(): void {
    const modes = document.createElement('div');
    modes.className = 'motion-modes';
    modes.innerHTML = `
      <button class="mode-seg ${this.localMode ? 'active' : ''}" data-mode="pack">原生动画包</button>
      <button class="mode-seg ${this.localMode ? '' : 'active'}" data-mode="custom">自制通用动作</button>`;
    modes.querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
      button.onclick = () => {
        const nextLocal = button.dataset.mode === 'pack';
        if (this.localMode === nextLocal) return;
        this.localMode = nextLocal;
        if (nextLocal) {
          this.activeEmote = 'none';
          this.callbacks.onPlayEmote('none');
        } else {
          this.callbacks.localPanel.stop();
        }
        this.renderActionsTab();
      };
    });

    this.panelBodyEl.replaceChildren(modes);
    if (this.localMode) {
      this.callbacks.localPanel.mount(this.panelBodyEl);
    } else {
      this.renderGeneralActions();
    }
  }

  private renderGeneralActions(): void {
    const activeEmoteMeta = EMOTES.find((e) => e.id === this.activeEmote);
    const cats: { id: CustomActionCat; label: string }[] = [
      { id: 'all', label: '全部' },
      { id: 'social', label: '社交' },
      { id: 'emote', label: '情绪' },
      { id: 'dance', label: '舞蹈' },
    ];
    const filtered = this.customActionCat === 'all'
      ? EMOTES
      : EMOTES.filter((e) => e.category === this.customActionCat);

    const wrap = document.createElement('div');
    wrap.className = 'custom-motion';
    wrap.innerHTML = `
      <div class="action-cat-pills">
        ${cats.map((c) =>
          `<button class="choice-pill ${c.id === this.customActionCat ? 'active' : ''}" data-cat="${c.id}">${c.label}</button>`
        ).join('')}
      </div>
      <div class="motion-clips">
        ${filtered.map((e) =>
          `<button class="${e.id === this.activeEmote ? 'active' : ''}" data-emote="${e.id}" title="${e.subtitle}">${e.name}</button>`
        ).join('')}
      </div>
      <div class="motion-player">
        <div class="motion-player-head">
          <span class="motion-player-title">
            <span class="action-status-dot ${activeEmoteMeta ? 'playing' : ''}"></span>
            <span>${activeEmoteMeta ? `正在演绎：${activeEmoteMeta.name}` : '点击上方动作开始演绎'}</span>
          </span>
          <button class="motion-text-btn" id="btn-stop-emote" ${activeEmoteMeta ? '' : 'disabled'}>恢复站姿</button>
        </div>
        <div class="speed-row">
          <span class="speed-label">速度</span>
          <div class="speed-pills" role="group" aria-label="动作播放速度">
            ${EMOTE_RATES.map((rate) =>
              `<button class="speed-pill ${rate === this.emoteRate ? 'active' : ''}" data-erate="${rate}">${rate}x</button>`
            ).join('')}
          </div>
        </div>
      </div>
    `;

    wrap.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((btn) => {
      btn.onclick = () => {
        this.customActionCat = btn.dataset.cat as CustomActionCat;
        this.renderActionsTab();
      };
    });

    wrap.querySelectorAll<HTMLButtonElement>('[data-emote]').forEach((btn) => {
      btn.onclick = () => {
        const emoteId = btn.dataset.emote as EmoteId;
        const nextEmote: EmoteId = this.activeEmote === emoteId ? 'none' : emoteId;
        this.activeEmote = nextEmote;
        this.callbacks.onPlayEmote(nextEmote);
        this.renderActionsTab();
      };
    });

    wrap.querySelector('#btn-stop-emote')?.addEventListener('click', () => {
      this.activeEmote = 'none';
      this.callbacks.onPlayEmote('none');
      this.renderActionsTab();
    });

    wrap.querySelectorAll<HTMLButtonElement>('[data-erate]').forEach((btn) => {
      btn.onclick = () => {
        this.emoteRate = Number(btn.dataset.erate);
        this.callbacks.onEmoteRateChange(this.emoteRate);
        wrap.querySelectorAll<HTMLButtonElement>('[data-erate]').forEach((b) =>
          b.classList.toggle('active', Number(b.dataset.erate) === this.emoteRate));
      };
    });

    this.panelBodyEl.append(wrap);
  }

  private renderSceneTab(): void {
    const lights = { auto: '随场景', dawn: '黎明', day: '白天', afternoon: '午后', night: '夜晚' };
    this.panelBodyEl.innerHTML = `
      <div class="section-label"><span>环境光影</span></div>
      <div class="slot-list">
        ${Object.entries(lights).map(([key, label]) =>
          `<button class="choice-pill ${key === this.lighting ? 'active' : ''}" data-light="${key}">${label}</button>`).join('')}
      </div>
      <div class="section-label">
        <label for="exposure">画面亮度</label>
        <span class="section-value" id="brightness">${Math.round(this.exposure * 100)}%</span>
      </div>
      <input id="exposure" type="range" min="0.25" max="1" step="0.01" value="${this.exposure}" class="sky-slider">
      <div class="section-label section-divider">
        <span>主题场景</span>
      </div>
      <div class="card-grid single-col">
        ${SCENES.map((sc) => {
          const [c1, c2] = sc.swatch ?? ['#2d3566', '#f2a47e'];
          return `
            <button class="item-card scene-card ${sc.id === this.state.scene ? 'active' : ''}" data-scene="${sc.id}">
              <div class="scene-banner" style="background: linear-gradient(155deg, ${c1}, ${c2});"></div>
              <div style="flex:1;min-width:0;">
                <div class="card-top">
                  <span class="item-name">${sc.name}</span>
                  ${sc.tag ? `<span class="item-tag">${sc.tag}</span>` : ''}
                </div>
                <div class="item-sub" style="margin-top:4px;">${sc.subtitle}</div>
              </div>
            </button>
          `;
        }).join('')}
      </div>
    `;

    this.panelBodyEl.querySelectorAll<HTMLButtonElement>('[data-light]').forEach(btn => {
      btn.onclick = () => {
        this.lighting = btn.dataset.light as LightingMode;
        this.callbacks.onLightChange(this.lighting);
        this.renderSceneTab();
      };
    });
    const slider = this.panelBodyEl.querySelector<HTMLInputElement>('#exposure')!;
    slider.oninput = () => {
      this.exposure = slider.valueAsNumber;
      this.panelBodyEl.querySelector('#brightness')!.textContent = Math.round(this.exposure * 100) + '%';
      this.callbacks.onExposureChange(this.exposure);
    };
    this.panelBodyEl.querySelectorAll<HTMLButtonElement>('.scene-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.updateState({ scene: btn.dataset.scene as Look['scene'] }, { sparkle: false });
      });
    });
  }

  private lookSubtitle(state: SavedLook['state']): string {
    const names = ['body', 'wing'].map(key => {
      const item = this.slots.find(s => s.key === key)?.items.find(i => i.name === state.worn[key]);
      return item ? displayName(item).title : '';
    });
    const scene = SCENES.find(s => s.id === state.scene)?.name.split('·')[0].trim();
    return [...names, scene].filter(Boolean).join(' · ');
  }

  private renderPresetsTab(): void {
    const allPresets = this.savedLooks;
    this.panelBodyEl.innerHTML = `
      <div class="save-bar">
        <input class="save-input" id="preset-name-input" type="text" maxlength="18" placeholder="给当前穿搭起个名字..." />
        <button class="glass-btn accent" id="btn-save-preset">保存</button>
      </div>

      <div class="section-label">
        <span>我的方案</span>
        <span class="section-value">${allPresets.length} 套</span>
      </div>
      ${allPresets.length ? `
        <div class="card-grid single-col">
          ${allPresets
            .map(
              (look) => `
            <div class="item-card preset-card" data-preset="${look.id}">
              <div class="preset-row">
                <div style="min-width:0;">
                  <div class="item-name">${escapeText(look.name)}</div>
                  <div class="item-sub" style="margin-top:3px;">${escapeText(this.lookSubtitle(look.state))}</div>
                </div>
                <button class="delete-btn" data-del="${look.id}" title="删除此方案">删除</button>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      ` : `<div class="empty-hint">还没有保存的穿搭方案，搭配好后在上方起个名字保存吧。</div>`}
    `;

    const input = this.panelBodyEl.querySelector<HTMLInputElement>('#preset-name-input')!;
    const saveBtn = this.panelBodyEl.querySelector<HTMLButtonElement>('#btn-save-preset')!;
    const doSave = () => {
      const name = input.value.trim() || `星光穿搭 #${this.savedLooks.length + 1}`;
      const { gait: _gait, ...outfit } = this.state;
      const newLook: SavedLook = {
        id: `user-${Date.now()}`,
        name,
        subtitle: this.lookSubtitle(this.state),
        state: structuredClone({
          ...outfit,
          dyes: Object.fromEntries(Object.entries(this.state.dyes ?? {}).filter(([id]) => Object.values(this.state.worn).includes(id))),
        }),
        createdAt: Date.now(),
      };
      this.savedLooks.unshift(newLook);
      this.persistSavedLooks();
      input.value = '';
      this.showToast(`已保存穿搭方案「${name}」✦`);
      this.renderPresetsTab();
    };
    saveBtn.addEventListener('click', doSave);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doSave();
    });

    this.panelBodyEl.querySelectorAll<HTMLElement>('.preset-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('.delete-btn')) return;
        const found = allPresets.find((p) => p.id === card.dataset.preset);
        if (found) {
          const dyes = { ...this.state.dyes };
          for (const id of Object.values(found.state.worn)) delete dyes[id];
          this.state = {
            ...structuredClone(found.state),
            // Old presets may still include a gait. Keep the global choice.
            gait: this.state.gait,
            dyes: { ...dyes, ...cleanDyes(found.state.dyes) },
          };
          this.callbacks.onDyes(this.state.dyes!);
          this.activeCamera = 'full';
          this.callbacks.onStateChange(structuredClone(this.state), { sparkle: true, focus: 'full' });
          this.renderAll();
          this.showToast(`已切换方案「${found.name}」✨`);
        }
      });
    });

    this.panelBodyEl.querySelectorAll<HTMLButtonElement>('.delete-btn').forEach((del) => {
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        this.savedLooks = this.savedLooks.filter((l) => l.id !== del.dataset.del);
        this.persistSavedLooks();
        this.renderPresetsTab();
        this.showToast('已删除该穿搭方案');
      });
    });
  }

  private renderCameraDock(): void {
    const views: { id: CameraFocus; label: string }[] = [
      { id: 'full', label: '全身' },
      { id: 'head', label: '特写' },
      { id: 'back', label: '背面' },
      { id: 'wide', label: '远景' },
    ];
    this.cameraDockEl.innerHTML = `
      <div class="dock-group">
        ${views
          .map(
            (v) =>
              `<button class="cam-pill ${v.id === this.activeCamera ? 'active' : ''}" data-cam="${v.id}">${v.label}</button>`
          )
          .join('')}
      </div>
      <div class="dock-group">
        <button class="cam-pill ${this.seatState.sitting ? 'active' : ''}" id="btn-sit-action" title="坐上附近凳子或长椅（快捷键 E）" ${this.seatState.available || this.seatState.sitting ? '' : 'hidden'}>${this.seatState.sitting ? '起身' : '坐下'}</button>
        <button class="cam-pill" id="btn-jump-action" title="点击或按空格键跳跃">跃起</button>
        <button class="cam-pill" id="btn-reset-pos" title="回到场景中心">归位</button>
        <button class="cam-pill help-trigger ${this.helpOpen ? 'active' : ''}" id="btn-help" title="查看快捷操控" aria-expanded="${this.helpOpen}">?</button>
      </div>
      <div class="dock-group" id="dock-prop-group" ${this.propState.hasProp || this.propState.placedCount > 0 ? '' : 'hidden'}>
        <button class="cam-pill ${this.propState.mode === 'hand' ? 'active' : ''}" id="btn-prop-hold" title="手持或收回当前道具（快捷键 Q）" ${this.propState.hasProp && this.propState.canHold ? '' : 'hidden'}>${this.propState.mode === 'hand' ? '收回背上' : '拿在手上'}</button>
        <button class="cam-pill ${this.propState.currentIsPlaced ? 'active' : ''}" id="btn-prop-place" title="将道具摆放到身前地面或收回（快捷键 F）" ${this.propState.hasProp && this.propState.canPlace ? '' : 'hidden'}>${this.propState.currentIsPlaced ? '收回道具' : '放到地上'}</button>
        <button class="cam-pill" id="btn-prop-sparkle" title="燃放星光烟花（快捷键 R）" ${this.propState.mode === 'hand' && this.propState.hasSparkleBurst ? '' : 'hidden'}>✦ 烟花</button>
        <button class="cam-pill" id="btn-prop-clear" title="收起场景中所有摆放的道具" ${this.propState.placedCount > 0 && !this.propState.currentIsPlaced ? '' : 'hidden'}>收起摆放(${this.propState.placedCount})</button>
      </div>
      <div class="help-popover" ${this.helpOpen ? '' : 'hidden'}>
        <div class="help-title">快捷操控</div>
        <div><kbd>WASD</kbd> 自由行走 · <kbd>Shift</kbd> 疾跑 · <kbd>Space</kbd> 跃起</div>
        <div><kbd>E</kbd> 坐凳/起身 · <kbd>Q</kbd> 道具：拿起→放地上→收起</div>
        <div><kbd>F</kbd> 直接放地上/收回 · <kbd>R</kbd> 烟花棒放烟花</div>
      </div>
    `;

    this.cameraDockEl.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cam = btn.dataset.cam as CameraFocus;
        this.activeCamera = cam;
        this.callbacks.onCameraFocus(cam);
        this.renderCameraDock();
        this.renderPhotoBar();
      });
    });

    this.sitBtnEl = this.cameraDockEl.querySelector<HTMLButtonElement>('#btn-sit-action') ?? undefined;
    this.sitBtnEl?.addEventListener('click', () => {
      this.callbacks.onSitToggle();
    });
    this.propGroupEl = this.cameraDockEl.querySelector<HTMLElement>('#dock-prop-group') ?? undefined;
    this.propHoldBtnEl = this.cameraDockEl.querySelector<HTMLButtonElement>('#btn-prop-hold') ?? undefined;
    this.propPlaceBtnEl = this.cameraDockEl.querySelector<HTMLButtonElement>('#btn-prop-place') ?? undefined;
    this.propSparkleBtnEl = this.cameraDockEl.querySelector<HTMLButtonElement>('#btn-prop-sparkle') ?? undefined;
    this.propClearBtnEl = this.cameraDockEl.querySelector<HTMLButtonElement>('#btn-prop-clear') ?? undefined;

    this.propHoldBtnEl?.addEventListener('click', () => this.callbacks.onPropHoldToggle());
    this.propPlaceBtnEl?.addEventListener('click', () => this.callbacks.onPropPlaceToggle());
    this.propSparkleBtnEl?.addEventListener('click', () => this.callbacks.onPropSparkle());
    this.propClearBtnEl?.addEventListener('click', () => this.callbacks.onPropClearAll());
    this.cameraDockEl.querySelector('#btn-jump-action')?.addEventListener('click', () => {
      this.callbacks.onJump();
    });
    this.cameraDockEl.querySelector('#btn-reset-pos')?.addEventListener('click', () => {
      this.callbacks.onResetPosition();
    });
    this.cameraDockEl.querySelector('#btn-help')?.addEventListener('click', () => {
      this.helpOpen = !this.helpOpen;
      this.renderCameraDock();
    });
  }

  private renderPhotoBar(): void {
    const views: { id: CameraFocus; label: string }[] = [
      { id: 'full', label: '全身' },
      { id: 'head', label: '特写' },
      { id: 'back', label: '背面' },
      { id: 'wide', label: '远景' },
    ];
    const blooms: { id: 'soft' | 'dreamy' | 'radiant'; label: string; strength: number }[] = [
      { id: 'soft', label: '柔光', strength: 0.12 },
      { id: 'dreamy', label: '梦幻', strength: 0.22 },
      { id: 'radiant', label: '星芒', strength: 0.56 },
    ];

    this.photoBarEl.innerHTML = `
      ${views
        .map(
          (v) =>
            `<button class="cam-pill ${v.id === this.activeCamera ? 'active' : ''}" data-pcam="${v.id}">${v.label}</button>`
        )
        .join('')}
      <div class="photo-divider"></div>
      ${blooms
        .map(
          (b) =>
            `<button class="cam-pill ${b.id === this.bloomLevel ? 'active' : ''}" data-bloom="${b.id}" data-strength="${b.strength}">${b.label}</button>`
        )
        .join('')}
      <div class="photo-divider"></div>
      <button class="glass-btn accent" id="btn-export-png">⬇ 导出 PNG</button>
      <button class="glass-btn" id="btn-exit-photo">退出</button>
    `;

    this.photoBarEl.querySelectorAll<HTMLButtonElement>('[data-pcam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cam = btn.dataset.pcam as CameraFocus;
        this.activeCamera = cam;
        this.callbacks.onCameraFocus(cam);
        this.renderPhotoBar();
        this.renderCameraDock();
      });
    });

    this.photoBarEl.querySelectorAll<HTMLButtonElement>('[data-bloom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.bloomLevel = btn.dataset.bloom as typeof this.bloomLevel;
        this.callbacks.onBloomChange(parseFloat(btn.dataset.strength!));
        this.renderPhotoBar();
      });
    });

    this.photoBarEl.querySelector('#btn-export-png')!.addEventListener('click', () => {
      const dataUrl = this.callbacks.onSnapshot();
      const link = document.createElement('a');
      link.download = `starlight-haven-${Date.now()}.png`;
      link.href = dataUrl;
      link.click();
      this.showToast('高清穿搭截图已导出 📷');
    });

    this.photoBarEl.querySelector('#btn-exit-photo')!.addEventListener('click', () => {
      this.togglePhotoMode(false);
    });
  }

  private updateState(
    patch: Partial<Look>,
    options?: { sparkle?: boolean; focus?: CameraFocus; dressSlot?: string }
  ): void {
    this.state = {
      ...this.state,
      ...patch,
    };
    this.callbacks.onStateChange(structuredClone(this.state), options);
    this.renderAll();
  }

  private randomizeLook() {
    const worn: Look['worn'] = {};
    for (const slot of this.slots) {
      if (!slot.items.length || (!['body', 'hair', 'mask', 'wing'].includes(slot.key) && Math.random() < 0.65)) continue;
      worn[slot.key] = slot.items[Math.floor(Math.random() * slot.items.length)].name;
    }
    this.activeCamera = 'full';
    this.updateState({ worn }, { sparkle: true, focus: 'full' });
  }

  private togglePhotoMode(enable: boolean): void {
    this.helpOpen = false;
    if (enable && this.nestEditMode) {
      this.callbacks.nestManager.setEditMode(false);
    }
    document.body.classList.toggle('photo-mode', enable);
    this.callbacks.onPhotoModeChange(enable);
    if (enable) {
      this.showToast('已进入拍照模式 · 可自由拖转构图，按 Esc 退出');
    }
  }

  public showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, 2400);
  }

  private loadSavedLooks(): SavedLook[] {
    let existing: SavedLook[] = [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) existing = parsed;
      }
    } catch {
      existing = [];
    }

    const availableBySlot = new Map<string, Set<string>>(
      this.slots.map((s) => [s.key, new Set(s.items.map((i) => i.name))])
    );
    const { looks, migratedCount } = migrateLegacyLooks(existing, availableBySlot, this.state.worn);
    if (migratedCount > 0) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(looks));
      } catch {
        // Ignore storage quota errors gracefully
      }
    }
    return looks;
  }

  private persistSavedLooks(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.savedLooks));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }
}
