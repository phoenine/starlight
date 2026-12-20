import {
  ACCESSORIES,
  AVATARS,
  BUILTIN_PRESETS,
  CAPES,
  DEFAULT_STATE,
  DYE_PALETTE,
  HAIRS,
  HEIGHT_PRESETS,
  MASKS,
  OUTFITS,
  SCENES,
  STANCES,
} from '../data/catalog';
import {
  CameraFocus,
  CatalogItem,
  CategoryTab,
  DyeColors,
  SavedLook,
  WardrobeState,
} from '../types/wardrobe';

const STORAGE_KEY = 'sky_wardrobe_saved_looks_v1';

export interface WardrobeUICallbacks {
  onStateChange: (next: WardrobeState, options?: { sparkle?: boolean; focus?: CameraFocus }) => void;
  onCameraFocus: (focus: CameraFocus) => void;
  onBloomChange: (strength: number) => void;
  onPhotoModeChange: (enabled: boolean) => void;
  onImportLocalGlb: (file: File) => void;
  onJump: () => void;
  onResetPosition: () => void;
  onSnapshot: () => string;
}

const TAB_LABELS: { id: CategoryTab; label: string }[] = [
  { id: 'character', label: '角色' },
  { id: 'cape', label: '斗篷' },
  { id: 'hair', label: '发型' },
  { id: 'mask', label: '面具' },
  { id: 'outfit', label: '服饰' },
  { id: 'accessory', label: '配饰' },
  { id: 'scene', label: '场景' },
  { id: 'presets', label: '方案' },
];

type DyeChannel = keyof DyeColors;

const DYE_CHANNELS: { key: DyeChannel; label: string }[] = [
  { key: 'capePrimary', label: '斗篷主色' },
  { key: 'capeTrim', label: '边纹/光翼' },
  { key: 'outfitPrimary', label: '服饰主色' },
  { key: 'lightAccent', label: '星光眸色' },
];

export class WardrobeUI {
  private root: HTMLElement;
  private state: WardrobeState;
  private callbacks: WardrobeUICallbacks;

  private activeTab: CategoryTab = 'cape';
  private activeDyeChannel: DyeChannel = 'capePrimary';
  private activeCamera: CameraFocus = 'full';
  private bloomLevel: 'soft' | 'dreamy' | 'radiant' = 'dreamy';
  private savedLooks: SavedLook[] = [];
  private toastTimer = 0;

  // Persistent DOM anchors
  private sceneSubtitleEl!: HTMLElement;
  private tabStripEl!: HTMLElement;
  private panelBodyEl!: HTMLElement;
  private dyeSectionEl!: HTMLElement;
  private cameraDockEl!: HTMLElement;
  private photoBarEl!: HTMLElement;
  private toastEl!: HTMLElement;

  constructor(root: HTMLElement, initialState: WardrobeState, callbacks: WardrobeUICallbacks) {
    this.root = root;
    this.state = structuredClone(initialState);
    this.callbacks = callbacks;
    this.savedLooks = this.loadSavedLooks();

    this.mountLayout();
    this.renderAll();

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.body.classList.contains('photo-mode')) {
        this.togglePhotoMode(false);
      }
    });
  }

  private mountLayout(): void {
    this.root.innerHTML = `
      <div class="brand-badge">
        <div class="brand-star">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
            <path d="M12 1 L14.8 9.2 L23 12 L14.8 14.8 L12 23 L9.2 14.8 L1 12 L9.2 9.2 Z"/>
          </svg>
        </div>
        <div>
          <div class="brand-title">光·遇 换装工坊</div>
          <div class="brand-sub" id="scene-subtitle">遇境 · 暮色星海</div>
        </div>
      </div>

      <div class="top-actions">
        <button class="glass-btn" id="btn-randomize" title="随机生成一套光之子穿搭">✦ 随机穿搭</button>
        <button class="glass-btn accent" id="btn-photo-mode" title="进入纯净拍照模式并导出高清图">📷 拍照模式</button>
      </div>

      <div class="camera-dock" id="camera-dock"></div>

      <aside class="studio-panel">
        <nav class="tab-strip" id="tab-strip"></nav>
        <div class="panel-body" id="panel-body"></div>
        <div class="dye-section" id="dye-section"></div>
      </aside>

      <div class="photo-bar" id="photo-bar"></div>
      <div class="sky-toast" id="sky-toast"></div>
    `;

    this.sceneSubtitleEl = this.root.querySelector('#scene-subtitle')!;
    this.tabStripEl = this.root.querySelector('#tab-strip')!;
    this.panelBodyEl = this.root.querySelector('#panel-body')!;
    this.dyeSectionEl = this.root.querySelector('#dye-section')!;
    this.cameraDockEl = this.root.querySelector('#camera-dock')!;
    this.photoBarEl = this.root.querySelector('#photo-bar')!;
    this.toastEl = this.root.querySelector('#sky-toast')!;

    this.root.querySelector('#btn-randomize')!.addEventListener('click', () => this.randomizeLook());
    this.root.querySelector('#btn-photo-mode')!.addEventListener('click', () => this.togglePhotoMode(true));
  }

  private renderAll(): void {
    const activeScene = SCENES.find((s) => s.id === this.state.scene);
    this.sceneSubtitleEl.textContent = activeScene ? activeScene.name : '遇境';

    this.renderTabs();
    this.renderPanelBody();
    this.renderDyeSection();
    this.renderCameraDock();
    this.renderPhotoBar();
  }

  private renderTabs(): void {
    this.tabStripEl.innerHTML = TAB_LABELS.map(
      (t) =>
        `<button class="tab-btn ${t.id === this.activeTab ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`
    ).join('');

    this.tabStripEl.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.tab as CategoryTab;
        this.activeTab = nextTab;

        // Smart camera focus per wardrobe category
        const focusMap: Partial<Record<CategoryTab, CameraFocus>> = {
          hair: 'head',
          mask: 'head',
          cape: 'back',
          accessory: 'full',
          character: 'full',
          outfit: 'full',
          scene: 'wide',
        };
        const focus = focusMap[nextTab];
        if (focus) {
          this.activeCamera = focus;
          this.callbacks.onCameraFocus(focus);
        }

        // Auto-switch active dye channel when picking cape or outfit
        if (nextTab === 'cape') this.activeDyeChannel = 'capePrimary';
        else if (nextTab === 'outfit') this.activeDyeChannel = 'outfitPrimary';
        else if (nextTab === 'mask' || nextTab === 'accessory') this.activeDyeChannel = 'lightAccent';

        this.renderAll();
      });
    });
  }

  private renderPanelBody(): void {
    switch (this.activeTab) {
      case 'character':
        this.renderCharacterTab();
        break;
      case 'cape':
        this.renderCatalogGrid('斗篷样式（含微风飘动与光翼星纹）', CAPES, this.state.cape, (item) => {
          this.updateState(
            {
              cape: item.id,
              dyes: {
                ...this.state.dyes,
                capePrimary: item.defaultCapeColor ?? this.state.dyes.capePrimary,
                capeTrim: item.defaultTrimColor ?? this.state.dyes.capeTrim,
              },
            },
            { sparkle: true }
          );
        });
        break;
      case 'hair':
        this.renderCatalogGrid('经典发型与头冠', HAIRS, this.state.hair, (item) => {
          this.updateState({ hair: item.id }, { sparkle: true });
        });
        break;
      case 'mask':
        this.renderCatalogGrid('面具与星辉双眸', MASKS, this.state.mask, (item) => {
          // Chibi mask convenience hint: doesn't force overwrite unless user wants, just swaps mask cleanly
          this.updateState({ mask: item.id }, { sparkle: true });
        });
        break;
      case 'outfit':
        this.renderCatalogGrid('裤装与旅人服饰', OUTFITS, this.state.outfit, (item) => {
          this.updateState({ outfit: item.id }, { sparkle: true });
        });
        break;
      case 'accessory':
        this.renderCatalogGrid('头饰、围巾与背饰道具', ACCESSORIES, this.state.accessory, (item) => {
          this.updateState({ accessory: item.id }, { sparkle: true });
        });
        break;
      case 'scene':
        this.renderSceneTab();
        break;
      case 'presets':
        this.renderPresetsTab();
        break;
    }
  }

  private renderCharacterTab(): void {
    const heightLabel = `${Math.round(this.state.height * 100)}%`;
    this.panelBodyEl.innerHTML = `
      <div class="section-label">
        <span>人物角色形态</span>
        <span class="section-value">支持精雕 GLB</span>
      </div>
      <div class="card-grid" id="avatar-grid">
        ${AVATARS.map((a) => this.renderItemCardHtml(a, a.id === this.state.avatar)).join('')}
      </div>

      <div style="margin-top:10px;display:flex;align-items:center;gap:8px;">
        <label class="glass-btn" style="width:100%;justify-content:center;border-radius:10px;padding:8px 12px;" title="从本机直接载入任意混元3D/Blender导出的 .glb 模型预览">
          📥 导入本地 .glb 角色预览
          <input type="file" id="glb-file-input" accept=".glb,.gltf" style="display:none;" />
        </label>
      </div>

      <div class="section-label">
        <span>身高体型（矮人 ~ 1号高个）</span>
        <span class="section-value" id="height-val">${heightLabel}</span>
      </div>
      <div class="pill-row" id="height-pills">
        ${HEIGHT_PRESETS.map(
          (p) =>
            `<button class="choice-pill ${Math.abs(this.state.height - p.value) < 0.03 ? 'active' : ''}" data-h="${p.value}" title="${p.desc}">${p.label}</button>`
        ).join('')}
      </div>
      <input type="range" class="sky-slider" id="height-slider" min="0.72" max="1.24" step="0.01" value="${this.state.height}" />

      <div class="section-label">
        <span>角色站姿</span>
      </div>
      <div class="pill-row" id="stance-pills">
        ${STANCES.map(
          (s) =>
            `<button class="choice-pill ${s.id === this.state.stance ? 'active' : ''}" data-stance="${s.id}" title="${s.subtitle}">${s.name}</button>`
        ).join('')}
      </div>
    `;

    this.panelBodyEl.querySelectorAll<HTMLButtonElement>('#avatar-grid .item-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.updateState({ avatar: btn.dataset.id as WardrobeState['avatar'] }, { sparkle: true });
      });
    });

    const glbInput = this.panelBodyEl.querySelector<HTMLInputElement>('#glb-file-input');
    if (glbInput) {
      glbInput.addEventListener('change', () => {
        const file = glbInput.files?.[0];
        if (file) {
          this.state.avatar = 'sculpted-traveler';
          this.callbacks.onImportLocalGlb(file);
          this.renderAll();
          this.showToast(`已载入本地 3D 模型「${file.name}」✦`);
        }
      });
    }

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
        this.updateState({ stance: btn.dataset.stance as WardrobeState['stance'] }, { sparkle: false });
      });
    });
  }

  private renderCatalogGrid<T extends string>(
    title: string,
    items: CatalogItem<T>[],
    activeId: T,
    onSelect: (item: CatalogItem<T>) => void
  ): void {
    this.panelBodyEl.innerHTML = `
      <div class="section-label">
        <span>${title}</span>
        <span class="section-value">${items.length} 款</span>
      </div>
      <div class="card-grid">
        ${items.map((item) => this.renderItemCardHtml(item, item.id === activeId)).join('')}
      </div>
    `;

    this.panelBodyEl.querySelectorAll<HTMLButtonElement>('.item-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = items.find((i) => i.id === btn.dataset.id);
        if (found) onSelect(found);
      });
    });
  }

  private renderSceneTab(): void {
    this.panelBodyEl.innerHTML = `
      <div class="section-label">
        <span>光遇主题场景</span>
        <span class="section-value">实时光影与粒子氛围</span>
      </div>
      <div class="card-grid single-col">
        ${SCENES.map((sc) => {
          const [c1, c2] = sc.swatch ?? ['#2d3566', '#f2a47e'];
          return `
            <button class="item-card scene-card ${sc.id === this.state.scene ? 'active' : ''}" data-scene="${sc.id}">
              <div class="scene-banner" style="background: linear-gradient(155deg, ${c1}, ${c2});"></div>
              <div style="flex:1;">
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

    this.panelBodyEl.querySelectorAll<HTMLButtonElement>('.scene-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.updateState({ scene: btn.dataset.scene as WardrobeState['scene'] }, { sparkle: false });
      });
    });
  }

  private renderPresetsTab(): void {
    const allPresets = [...this.savedLooks, ...BUILTIN_PRESETS];
    this.panelBodyEl.innerHTML = `
      <div class="section-label"><span>保存当前穿搭</span></div>
      <div class="save-bar">
        <input class="save-input" id="preset-name-input" type="text" maxlength="18" placeholder="给这套穿搭起个名字..." />
        <button class="glass-btn accent" id="btn-save-preset">保存</button>
      </div>

      <div class="section-label">
        <span>星盘穿搭方案</span>
        <span class="section-value">${allPresets.length} 套</span>
      </div>
      <div class="card-grid single-col">
        ${allPresets
          .map(
            (look) => `
          <div class="item-card preset-card" data-preset="${look.id}">
            <div class="preset-row">
              <div>
                <div class="item-name">${look.name}</div>
                <div class="item-sub" style="margin-top:3px;">${look.subtitle ?? '自定义收藏方案'}</div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;">
                ${
                  look.builtin
                    ? `<span class="item-tag">官方推荐</span>`
                    : `<button class="delete-btn" data-del="${look.id}" title="删除此方案">删除</button>`
                }
              </div>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    `;

    const input = this.panelBodyEl.querySelector<HTMLInputElement>('#preset-name-input')!;
    const saveBtn = this.panelBodyEl.querySelector<HTMLButtonElement>('#btn-save-preset')!;
    const doSave = () => {
      const name = input.value.trim() || `星光穿搭 #${this.savedLooks.length + 1}`;
      const capeName = CAPES.find((c) => c.id === this.state.cape)?.name ?? '';
      const hairName = HAIRS.find((h) => h.id === this.state.hair)?.name ?? '';
      const sceneName = SCENES.find((s) => s.id === this.state.scene)?.name.split('·')[0].trim() ?? '';
      const newLook: SavedLook = {
        id: `user-${Date.now()}`,
        name,
        subtitle: `${hairName} · ${capeName} · ${sceneName}`,
        state: structuredClone(this.state),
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
          this.state = structuredClone(found.state);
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

  private renderDyeSection(): void {
    // Hide dyeing drawer when viewing scene or presets tabs to maximize space
    const showDye = this.activeTab !== 'scene' && this.activeTab !== 'presets';
    this.dyeSectionEl.style.display = showDye ? 'block' : 'none';
    if (!showDye) return;

    const currentColor = this.state.dyes[this.activeDyeChannel];
    const palette = DYE_PALETTE[this.activeDyeChannel];

    this.dyeSectionEl.innerHTML = `
      <div class="dye-header">
        <span class="dye-title">✦ 自由染色工坊</span>
        <button class="dye-reset" id="btn-dye-reset">恢复默认</button>
      </div>
      <div class="dye-tabs">
        ${DYE_CHANNELS.map(
          (ch) =>
            `<button class="dye-tab ${ch.key === this.activeDyeChannel ? 'active' : ''}" data-ch="${ch.key}">${ch.label}</button>`
        ).join('')}
      </div>
      <div class="dye-swatches">
        ${palette
          .map(
            (hex) =>
              `<button class="dye-dot ${hex.toLowerCase() === currentColor.toLowerCase() ? 'active' : ''}" style="background:${hex};" data-hex="${hex}" title="${hex}"></button>`
          )
          .join('')}
        <label class="dye-picker-wrap" title="自定义取色">
          <input type="color" id="dye-custom-input" value="${currentColor}" />
        </label>
      </div>
    `;

    this.dyeSectionEl.querySelectorAll<HTMLButtonElement>('.dye-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeDyeChannel = btn.dataset.ch as DyeChannel;
        this.renderDyeSection();
      });
    });

    this.dyeSectionEl.querySelectorAll<HTMLButtonElement>('.dye-dot').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hex = btn.dataset.hex!;
        this.updateState(
          { dyes: { ...this.state.dyes, [this.activeDyeChannel]: hex } },
          { sparkle: false }
        );
      });
    });

    const picker = this.dyeSectionEl.querySelector<HTMLInputElement>('#dye-custom-input')!;
    picker.addEventListener('input', () => {
      this.state.dyes[this.activeDyeChannel] = picker.value;
      this.callbacks.onStateChange(structuredClone(this.state), { sparkle: false });
    });
    picker.addEventListener('change', () => this.renderDyeSection());

    this.dyeSectionEl.querySelector('#btn-dye-reset')!.addEventListener('click', () => {
      const activeCape = CAPES.find((c) => c.id === this.state.cape);
      this.updateState(
        {
          dyes: {
            capePrimary: activeCape?.defaultCapeColor ?? DEFAULT_STATE.dyes.capePrimary,
            capeTrim: activeCape?.defaultTrimColor ?? DEFAULT_STATE.dyes.capeTrim,
            outfitPrimary: DEFAULT_STATE.dyes.outfitPrimary,
            lightAccent: DEFAULT_STATE.dyes.lightAccent,
          },
        },
        { sparkle: false }
      );
      this.showToast('已恢复默认配色');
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
      ${views
        .map(
          (v) =>
            `<button class="cam-pill ${v.id === this.activeCamera ? 'active' : ''}" data-cam="${v.id}">${v.label}</button>`
        )
        .join('')}
      <span class="orbit-hint">WASD 走路 · Space 跳跃</span>
      <button class="cam-pill" id="btn-jump-action" title="点击或按空格键跳跃">跃起</button>
      <button class="cam-pill" id="btn-reset-pos" title="回到场景中心">归位</button>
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

    this.cameraDockEl.querySelector('#btn-jump-action')?.addEventListener('click', () => {
      this.callbacks.onJump();
    });
    this.cameraDockEl.querySelector('#btn-reset-pos')?.addEventListener('click', () => {
      this.callbacks.onResetPosition();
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
      { id: 'soft', label: '柔和光晕', strength: 0.18 },
      { id: 'dreamy', label: '梦幻柔光', strength: 0.34 },
      { id: 'radiant', label: '璀璨星芒', strength: 0.56 },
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
      <button class="glass-btn accent" id="btn-export-png">⬇ 导出高清 PNG</button>
      <button class="glass-btn" id="btn-exit-photo">退出拍照</button>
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
      link.download = `sky-wardrobe-${Date.now()}.png`;
      link.href = dataUrl;
      link.click();
      this.showToast('高清穿搭截图已导出 📷');
    });

    this.photoBarEl.querySelector('#btn-exit-photo')!.addEventListener('click', () => {
      this.togglePhotoMode(false);
    });
  }

  private renderItemCardHtml(item: CatalogItem, isActive: boolean): string {
    const [c1, c2] = item.swatch ?? ['#8890a8', '#ffe4a3'];
    return `
      <button class="item-card ${isActive ? 'active' : ''}" data-id="${item.id}">
        <div class="card-top">
          <div class="swatch-orb" style="background: linear-gradient(135deg, ${c1} 45%, ${c2});"></div>
          ${item.tag ? `<span class="item-tag">${item.tag}</span>` : ''}
        </div>
        <div class="item-name">${item.name}</div>
        <div class="item-sub">${item.subtitle}</div>
      </button>
    `;
  }

  private updateState(
    patch: Partial<WardrobeState>,
    options?: { sparkle?: boolean; focus?: CameraFocus }
  ): void {
    this.state = {
      ...this.state,
      ...patch,
      dyes: patch.dyes ? { ...patch.dyes } : { ...this.state.dyes },
    };
    this.callbacks.onStateChange(structuredClone(this.state), options);
    this.renderAll();
  }

  private randomizeLook(): void {
    const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const cape = pick(CAPES);
    const heightPreset = pick(HEIGHT_PRESETS);

    const next: WardrobeState = {
      avatar: pick(AVATARS).id,
      height: heightPreset.value,
      stance: pick(STANCES).id,
      cape: cape.id,
      hair: pick(HAIRS).id,
      mask: pick(MASKS).id,
      outfit: pick(OUTFITS).id,
      accessory: pick(ACCESSORIES).id,
      scene: pick(SCENES).id,
      dyes: {
        capePrimary: pick(DYE_PALETTE.capePrimary),
        capeTrim: pick(DYE_PALETTE.capeTrim),
        outfitPrimary: pick(DYE_PALETTE.outfitPrimary),
        lightAccent: pick(DYE_PALETTE.lightAccent),
      },
    };

    this.state = next;
    this.activeCamera = 'full';
    this.callbacks.onStateChange(structuredClone(this.state), { sparkle: true, focus: 'full' });
    this.renderAll();
    this.showToast('已随机搭配一套新造型 ✨');
  }

  private togglePhotoMode(enable: boolean): void {
    document.body.classList.toggle('photo-mode', enable);
    this.callbacks.onPhotoModeChange(enable);
    if (enable) {
      this.showToast('已进入拍照模式 · 可自由拖转构图，按 Esc 退出');
    }
  }

  private showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, 2400);
  }

  private loadSavedLooks(): SavedLook[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private persistSavedLooks(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.savedLooks));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }
}
