# 场景素材、许可与空间预算

项目仅用于本地、非商业原型。当前运行素材全部是可复现的 CC0 或项目内原创几何；整张游戏地图没有被下载或接入。路径均相对仓库根目录。

## 1. Quaternius — Stylized Nature MegaKit（Standard 免费版）

- 作者：[Quaternius](https://quaternius.com/)
- 来源：[项目主页](https://quaternius.com/packs/stylizednaturemegakit.html) / [itch.io 下载页](https://quaternius.itch.io/stylized-nature-megakit)
- 版本：Standard FREE（包内 `License_Standard.txt` 写明 68/116 个模型；完整版为付费 Pro/Source）
- 下载包：`Stylized Nature MegaKit[Standard].zip`，104,088,529 字节
- SHA-256：`298f6732b872e4cf7b30e6e7abf9641c7f6dc6b326df37ac089533ed7e3d58c9`
- 许可：**CC0 1.0 Universal**
- 许可副本：[LICENSE-Quaternius-CC0.txt](../public/models/nature/LICENSE-Quaternius-CC0.txt)
- 转换脚本：[pack_quaternius_nature.py](../scripts/pack_quaternius_nature.py)

| 运行时 GLB（`public/models/nature/`） | 源模型 | 源三角面 | 实际复用 |
| --- | --- | ---: | --- |
| `TwistedTree_1.glb` | TwistedTree_1 | 9,564 | 雨林古树 ×2 |
| `TwistedTree_3.glb` | TwistedTree_3 | 10,089 | 雨林古树 ×2 |
| `TwistedTree_4.glb` | TwistedTree_4 | 9,600 | 雨林古树 ×2 |
| `CommonTree_3.glb` | CommonTree_3 | 3,505 | 云野阔叶树 ×2 |
| `CommonTree_4.glb` | CommonTree_4 | 4,066 | 云野阔叶树 ×2 |
| `Fern_1.glb` | Fern_1 | 288 | 雨林蕨类 ×7 |
| `Bush_Common_Flowers.glb` | Bush_Common_Flowers | 1,368 | 云野花灌木 ×4 |

修改：glTF 外置 `.bin` 与贴图合成为单 GLB；2K/4K 贴图等比压至 512 px、内嵌 WebP；`Leaves_TwistedTree_C.png` 保留 alpha 叶形，把平坦秋红 RGB 改成雨林青绿。未改网格、UV、法线、alphaCutoff 或 doubleSided。

## 2. Kenney Nature Kit 2.1

- 作者：[Kenney](https://kenney.nl/)
- 来源：[Nature Kit](https://kenney.nl/assets/nature-kit)
- 下载包：官方 `kenney_nature-kit.zip`，10,537,521 字节
- SHA-256：`fa7974a0d342bfe63c38664ba9f8ec1a4aab8ea25f099bdc56870e33588c4d9d`
- 许可：**CC0 1.0 Universal**
- 许可副本：[LICENSE-Kenney-Nature.txt](../public/models/props/LICENSE-Kenney-Nature.txt)

| 运行时 GLB（`public/models/props/`） | 源模型 | 三角面 | 用途 |
| --- | --- | ---: | --- |
| `ruin_column.glb` | `statue_column.glb` | 122 | 遇境、霞谷、雨林、禁阁遗迹石柱 |
| `ruin_ring.glb` | `statue_ring.glb` | 76 | 雨林、禁阁石环雕饰 |
| `ruin_obelisk.glb` | `statue_obelisk.glb` | 38 | 霞谷冰原界外方尖碑 |
| `water_lily_large.glb` | `lily_large.glb` | 86 | 遇境水面睡莲大叶与花瓣（10 片实例化） |
| `water_lily_small.glb` | `lily_small.glb` | 52 | 遇境水面睡莲小叶（10 片实例化） |
| `moss_log.glb` | `log_large.glb` | 96 | 雨林苔木倒木 ×2 |
| `moss_stump.glb` | `stump_round.glb` | 56 | 雨林树桩 ×2 |
| `woodland_redcaps.glb` | `mushroom_redGroup.glb` | 144 | 雨林赤色发光小蘑菇 ×2 |
| `woodland_toadstools.glb` | `mushroom_tanGroup.glb` | 144 | 雨林金褐小蘑菇 ×2 |
| `moss_rock.glb` | `rock_largeD.glb` | 80 | 雨林发光苔岩 ×2 |
| `frost_pine_a.glb` | `tree_pineDefaultA.glb` | 230 | 霞谷冰霜松 ×3 |
| `frost_pine_b.glb` | `tree_pineDefaultB.glb` | 246 | 霞谷冰霜松 ×2 |
| `star_shard_a.glb` | `rock_tallA.glb` | 136 | 禁阁浮空星晶石 ×3 |
| `star_shard_b.glb` | `rock_tallB.glb` | 172 | 禁阁浮空星晶石 ×3 |

修改：仅重命名；Nature Kit 的石质类原件使用 `KHR_materials_unlit`，加载时转成受场景灯光的 `MeshStandardMaterial`，按各主题染成暮色紫、苔绿或冰蓝并加入很轻的自发光填充；睡莲重新染成暖暮色水面用的青绿/浅杏色，并按原始材质 primitive 做 `InstancedMesh`。网格、UV 未改。

第三批新增的 9 个 Nature Kit 模型同样只改名，不带贴图：运行时把 flat colour 材质转成 `MeshStandardMaterial` 后重新配色——倒木/树桩为苔绿树皮配暖木芯，赤菇/金褐菇的伞盖有较强柔和自发光，苔岩是青灰岩体配发光苔面，冰霜松是冰蓝树冠配靛紫树干，星晶石是靛紫岩体、冰蓝晶面和暖金发光晶脉。网格与 UV 未改。

## 3. Kenney Fantasy Town Kit 2.0

- 作者：[Kenney](https://kenney.nl/)
- 来源：[Fantasy Town Kit](https://kenney.nl/assets/fantasy-town-kit)
- 下载包：官方 `kenney_fantasy-town-kit.zip`，3,854,691 字节
- SHA-256：`1a7530c09f4d2fa2cdee259876f089334f8b1f27fa86a0c4f54ef86cdd8676ef`
- 许可：**CC0 1.0 Universal**
- 许可副本：[LICENSE-Kenney-FantasyTown.txt](../public/models/props/LICENSE-Kenney-FantasyTown.txt)

| 运行时 GLB（`public/models/props/`） | 源模型 | 三角面 | 用途 |
| --- | --- | ---: | --- |
| `wood_bench.glb` | `stall-bench.glb` | 180 | 云野木长凳 |
| `wood_stool.glb` | `stall-stool.glb` | 180 | 云野矮木凳 |
| `lantern_post.glb` | `lantern.glb` | 158 | 遇境、禁阁灯柱 |
| `star_basin.glb` | `fountain-round-detail.glb` | 1,628 | 遇境星潮石盆、霞谷冰湖石盆、禁阁星河石盆 |
| `market_cart.glb` | `cart.glb` | 608 | 云野花摊旁木推车（含两只轮子） |
| `flower_stall.glb` | `stall-red.glb` | 270 | 云野花摊 |
| `garden_fence.glb` | `fence.glb` | 84 | 云野两段弧形矮木栏（共 8 段） |
| `hill_pine_round.glb` | `tree-high-round.glb` | 126 | 云野远山低模松 ×4 |
| `hill_pine_tall.glb` | `tree-high.glb` | 200 | 云野远山低模松 ×2 |

修改：仅重命名；保留原色图集贴图，运行时用近白主题色轻染并叠加柔和边缘光。**四个带贴图的 GLB 通过相对 URI 共用 `public/models/props/Textures/colormap.png`**（512×512、11,143 字节，SHA-256 `4aac939dc33195e35caf8c382ee3cb170054da763577f22d3c22692ec6afccdf`，来自同一 Fantasy Town 包的 `Models/GLB format/Textures/colormap.png`）。该图集由 `scripts/localWardrobe.mjs` 一并 emit；若遗漏，GLTFLoader 仍会完成加载但木凳、木矮凳、灯柱与石盆都失去底图，看起来就是灰模。现已补回，并由自动检查扫描 GLB 的外部贴图 URI，避免再次漏发。

材质与光效也做了修正：

- `lantern_post` 保留图集的铜橙原色，并用 `emissiveMap` 自填；每个灯柱另加 HDR 玻璃灯芯（每主题暖金/薄荷青/冰蓝/禁忌紫金）、加色光晕 Sprite。界内灯柱各带一盏真实 `PointLight` 照到附近家具与地面，界外灯只留发光效果。雨林两盏地灯移到中央通道两侧，默认远景可见。
- `star_basin` 的冰蓝水面提高自发光至可触发 Bloom 的亮度，盆口加水色内环与主题金色外环；石体用调色板图集叠加低强度自填，并各带一盏水色 `PointLight`。亮度经过一轮收敛，避免在霞谷镜面上过曝成白色。
- `wood_bench` / `wood_stool` 恢复图集的木色与表面细节；不再用灰紫重染。网格、UV 未改。
- 第三批的 5 个 Fantasy Town 模型也共用同一张已加载图集，无额外贴图文件：木推车/花摊为近白暖色轻染并保留原图木色与酒红棚顶，矮栏保留红木色，远山松略微降饱和以融进云野绿色山坡。

## 4. 项目原创石质家具 GLB

由 [build_stone_furniture.py](../scripts/build_stone_furniture.py) 在 Blender 5.1 中从基础几何生成，不含第三方几何或贴图；使用两块无贴图 PBR 材质（石体 + 可染色发光嵌纹），由项目自身发布。

| 运行时 GLB（`public/models/props/`） | 三角面 | 大小 | 材质数 | 用途 |
| --- | ---: | ---: | ---: | --- |
| `stone_table.glb` | 3,440 | 95,084 B | 2 | 云野、禁阁星纹圆石桌 |
| `stone_stool.glb` | 904 | 26,784 B | 2 | 云野、禁阁矮石凳 |
| `stone_bench.glb` | 900 | 25,824 B | 2 | 遇境、雨林、霞谷石长凳 |

## 5. 扩大后的空间与填充

| 场景 | 可行走半径（旧 → 新） | 扩场地面 | 新增填充（除原有程序化内容） |
| --- | --- | --- | --- |
| 遇境 | 9.2 → **18.0 m** | 镜面浅滩保持半径 36/58，新增星潮边线与发光界标 | 2 石长凳、1 星纹石盆、4 小石柱、12 灯柱（6 界外 + 6 内圈灯道）、20 片实例化水面睡莲 |
| 云野 | 3.6 → **8.8 m** | 草坡顶面半径 3.4 → 9.4 m，草叶 2,400 → 5,200 株 | 6 棵阔叶树、7 株花灌木、1 石桌 + 3 石凳、1 木长凳 + 1 木矮凳 |
| 雨林 | 4.8 → **9.7 m** | 苔台顶面半径 2.6 → 10.4 m；雨区 ±8 → ±14 m | 6 棵扭曲古树、11 株蕨（7 株边界 + 4 株林下）、48 株实例化小发光蘑菇、2 石长凳、2 苔石柱、1 苔石环、2 苔地灯柱 |
| 霞谷 | 6.2 → **15.5 m** | 冰湖本来就延伸至半径 34 m；雪峰后移到约 50–68 m | 3 石长凳、1 石盆、4 冰石柱（2 近景 + 2 远景）、2 方尖碑、2 通道灯柱、36 块实例化冰晶、冰面金色边界线 |
| 禁阁 | 4.5 → **8.8 m** | 星台顶面半径 2.15 → 9.4 m；星轨半径 4.6/6.4 → 10.8/14.4 m | 1 石桌 + 3 石凳、1 石盆、2 石长凳、4 列柱、2 石环、2 灯柱 |

- 远景相机预设在 XZ 平面的前视距离从 6.25 调到 8.8 m，最大变焦距离 8.6 → 13.5 m，方便看清新空间。
- 角色走到边界时，顶部提示会说明场景边缘（如“草坡边缘 · 云海就在脚边”），不再是完全无反馈的空气墙。
- 桌面、石凳、木凳、石盆、灯柱及界内石柱/石环有圆形碰撞；界外远景柱子仅作装饰、不占碰撞。自动检查确认所有碰撞体都没有覆盖两个出生点。

第三批场景填充（独立 `ExtraDecor` 层，新增 14 个模型）：

- **云野**：右侧花摊 + 花摊旁木推车、场地边缘左右两段弧形矮木栏各 4 段（共 8 段），以及 6 棵远山低模松。花摊、推车与矮栏均在界内有碰撞，远山松在界外只做天际线。
- **雨林**：2 段苔木倒木、2 个树桩、2 块发光苔岩、2 簇赤色小蘑菇、2 簇金褐小蘑菇；倒木、树桩、苔岩带碰撞，小蘑菇只作贴地细节点缀。
- **霞谷**：界外 5 棵冰霜松，组成远离传送门的两侧冷杉群，并在镜面上形成倒影；不占碰撞。
- **禁阁**：界外漂浮的 6 块星晶石，穿插在暗色引力柱之间，靛紫岩体带冰蓝晶面与暖金发光晶脉；不占碰撞。
- **遇境**：没有继续堆新大件。已有 12 灯柱、水面花园、石盆、石凳与石柱已经形成完整层次，再堆会遮挡中心角色和换装主体。
- 看过但暂未采用：`windmill` 只是可转动的风车叶片总成，没有塔体；`watermill`、整套墙/屋顶/道路等大型城镇模块会改变主题舞台的比例；更多高面数 Quaternius 树木与现有 6+6 棵树功能重复，继续加会显著增加同屏三角面。它们保留作以后“整组城镇主题活动”的候选。

## 6. 运行预算

- 33 个新增运行时 GLB + 共用图集：**4,079,307 字节（约 4.08 MB）**、GLB 文件本身合计 **48,836 个三角面**；这是静态包体，不是同屏全部绘制量。第三批 14 个新源 GLB 只增加 **231,780 字节**，Town 新模型没有增加新贴图文件。
- 各场景新增装饰的主渲染预算（按当前网格/材质数估算，含实例化睡莲和灯芯/光晕/石盆光环；不含雨林实例化小蘑菇、霞谷冰晶，也不计少量石质投影的额外阴影 pass）：

| 场景 | 新增三角面（按摆放计） | 新增主渲染 draw call |
| --- | ---: | ---: |
| 遇境 | 7,192 | 61（另含 12 个灯芯/光晕、石盆 2 环、20 片睡莲 5 次） |
| 云野 | 41,255 | 54（第三批推车/花摊/围栏/远松 +18） |
| 雨林 | 65,150 | 65（含 2 套灯芯/光晕、第三批木石菇 +22；另含 48 株小蘑菇 2 次） |
| 霞谷 | 6,390 | 43（另含 36 块冰晶 1 次、2 套灯芯/光晕、石盆 2 环、冰松 +10） |
| 禁阁 | 11,460 | 56（含 2 套灯芯/光晕、石盆 2 环、星晶石 +18） |

- 同一模板的树/蕨/花灌木、石凳和石环共享已加载几何；48 株额外雨林小蘑菇是 2 个 `InstancedMesh`，36 块冰晶是 1 个，20 片睡莲共 5 个。按原图规律二次加密只增加两个 13.7 KB 的源 GLB；之后修复材质又补了 11.1 KB 共用图集。
- 第三批 14 个 GLB 只 **231,780 字节 / 2,592 个不重复三角面**；按摆放计 **5,600 三角面、+68 个主 pass draw call**（云野 +18、雨林 +22、霞谷 +10、禁阁 +18）。重复的远松、围栏、倒木、树桩、苔岩、蘑菇和星晶共享模板几何/材质。它们不新增点光源；Tree/Snow/Luminous 类不投阴影，推车、花摊、围栏、倒木、树桩、苔岩投小范围阴影。
- 实际局部 `PointLight`（不占 draw call，但会提高受光材质的逐像素着色成本）：遇境内圈 6 灯 + 石盆 = 7；云野 0；雨林 2；霞谷 2 灯 + 石盆 = 3；禁阁 2 灯 + 石盆 = 3。外圈 6 盏远灯只使用 HDR 灯芯与光晕，不加点光源。灯头球体为 14×10 段低模，光环 Torus 为 8×64/72 段。
- 外部植被贴图已压到 512 px WebP；家具和 Kenney 装饰为无贴图或内嵌小图集，未引入 Draco/Meshopt/KTX2 解码器依赖。
- 桌面、石凳等小型石质家具会走既有 1024² 阴影图；外部植被和发光嵌纹不额外画阴影。
- 本项目未做低端集显/手机的帧率基准；上述数字是静态预算，若目标设备吃紧，优先级最低的是雨林的后排蕨类与额外树克隆。

## 7. 验证

- `npm run build`：TypeScript 检查 + Vite 生产构建通过；`dist/models/props/` 含 26 个 GLB（`nature/` 另有 Quaternius 7 个），以及 `Textures/colormap.png`。
- `node scripts/check-scene-bounds.mjs`：通过五场景边界收束、3 秒实走、家具碰撞停止/切向滑移、出生点安全断言。
  - 五场景实际停点分别为 18.000 / 8.800 / 9.700 / 15.500 / 8.800 m。
  - 云野从出生地按远景镜头前进 3 秒走 **4.65 m**，超过旧 3.6 m 限制且尚未碰新 8.8 m 边界。
- `node scripts/check-scene-bounds.mjs` 第三批加入后通过：遇境 13、云野 16、雨林 10、霞谷 8、禁阁 15 个碰撞体，出生点均安全（脚本已把 `ExtraDecor` 的碰撞合并进真实 `CharacterController` 检查）。
- 同一脚本新增外部贴图检查：扫描 `public/models/{nature,props}/*.glb` 的 `images[].uri`，要求相对路径文件存在；当前全部通过。`npm run build` 的输出明确包含 `dist/models/props/Textures/colormap.png`。
- 浏览器实机预览（Vite `preview`）检查了五场景画面与家具加载；预览截图（第三批模型接入后的版本；遇境画面沿用已验证的灯光修复版，本轮没有新增物件）：
  - [遇境](./screenshots/scene-home.png)
  - [云野](./screenshots/nature-prairie.png)
  - [雨林](./screenshots/nature-forest.png)
  - [霞谷](./screenshots/scene-valley.png)
  - [禁阁](./screenshots/scene-vault.png)

## 8. 原图只读摆设参考与大地图路线（不接入）

2026-12-26 的第二次加密前，重新只读抽取了两个很小的原始 `Objects.level.bin` 到系统临时目录 `sky-bigmap/layout-ref/` 作为**布局参照**，分析后删除；没有把二进制、模型、贴图或采样放进项目。

- `RainForest` 样本有 536 个物件实例。数量最多的是 `Darkshroom_PlantA_01`（47）、`Darkshroom_SporeA_01_lo`（37）、`Darkshroom_PlantA_03`（21）。发光植物并不是均匀散点：同资源到最近邻的平均间距约 1.6 / 2.1 / 3.6 m；`SpStoneLantern2` 12 盏平均最近邻约 16.8 m，承担远距离路线节点。
- `Prairie_Island` 样本有 768 个实例，`Darkshroom_PlantA_01` 多达 140 个、`Darkshroom_PlantA_03` 23 个，仍以成簇的发光植物/花体为主；水母群（19 + 14 个）、小动物与环境光柱则按较大间隔沿场地铺开。
- 因此本项目没有逐件照搬原图，而是照此节奏改写为：① 把小型发光蘑菇加密到 48 株并让它们疏密不一地占据中景；② 蕨类分两层，7 株沿边界、4 株更小的进入林下；③ 遇境内圈 6 盏灯沿 ±45°/±90°/±135° 形成从石台到石盆的灯道，外圈 6 盏继续做远距节点；④ 霞谷的冰晶以每簇 3 块做 12 组贴着外圈，近景两根石柱和两盏通道灯呼应原图的门前对称；⑤ 云野把阔叶树从 4 株增到 6 株、花灌木从 4 株增到 7 株，围住新增草坪边缘而非铺满步行区。
- 原图只用于位置/簇间距/密度规律参考；本项目中的新几何仍然是 CC0 或自建，未复制原始网格或贴图。

2026-12-26 检查过 Google Play Android 镜像 `q3cc/Sky-mirror` 的 `0.35.2 (426499)` 清单，并用 HTTP Range 抽读了少量 `Objects.level.bin` 到系统临时目录，随后已删除。没有下载完整 APK 或 2.87 GB 镜像包，也没有把游戏原始数据写进项目。

`RainForest` 单个区域已有 536 个物件实例、125 种模型资源、366 个带贴图实例；`Prairie_Island` 有 768 / 174 / 507；`SunsetColosseum` 有 992 / 241 / 887。即使较小的 `Prairie_ButterflyFields` 也有 277 个实例、72 种资源，并依赖高分辨率地形、天空、游戏着色器和专用解码器。整图会显著抬高 draw call、贴图与显存成本，因此按用户要求改为**保留圆形主题舞台，只做轻量扩地与场景填充**。
