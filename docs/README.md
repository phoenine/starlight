# 文档目录（Docs）

本目录用于集中维护 **光·遇 换装工坊（Sky Wardrobe Studio）** 的产品需求、资产规范与开发说明。

## 文档索引

- [requirements.md](./requirements.md) — **完整项目需求文档**（产品目标、功能清单与完成状态、渲染标准、混元 3D + Blender 5.1 资产管线与后续迭代 Backlog）
- [modeling-prompts.md](./modeling-prompts.md) — **剩余 18 件单品正交建模参考图提示词库**（6 发型 / 4 服饰 / 5 配饰 / 3 角色素体）

## 常用开发命令

```powershell
# 启动本地开发预览服务（默认 http://127.0.0.1:5173/）
npm run dev -- --host 127.0.0.1 --port 5173

# TypeScript 类型检查 + 生产环境打包
npm run build

# 使用本机 Blender 5.1 重新绑骨、装配并导出 public/models/sky_rigged_wardrobe.glb
& "C:\Program Files\Blender Foundation\Blender 5.1\blender.exe" --background --python scripts/rig_and_assemble_sky.py -- --previews
```

## 核心目录结构

```text
guangyu/
├── docs/                # 需求与设计文档（Markdown）
├── hunyuan-refs/        # 供腾讯混元 3D（图生 3D）使用的纯净正交参考图
├── raw-assets/          # 混元 3D 导出的原始 .glb 模型
├── scripts/             # Blender 5.1 自动化减面、绑骨、权重传递与动画烘焙脚本
├── public/models/       # 优化后的 Web 端运行模型（sky_rigged_wardrobe.glb 等）
└── src/
    ├── core/            # Three.js 引擎、相机联动、Bloom 后处理、PMREM IBL
    ├── shaders/         # 天空盒、镜面水波、边缘柔光、风吹草浪、透光云团着色器
    ├── character/       # 角色骨骼动画驱动、混合换装管理、WASD 跑跳物理
    ├── wardrobe/        # 程序化风格化装扮生成器
    ├── scenes/          # 5 大光遇主题场景与动态氛围粒子
    ├── ui/              # 玻璃拟态换装面板、染色工坊、方案管理、拍照模式
    └── data/            # 角色、服饰、场景、色板与官方预设配置表
```
