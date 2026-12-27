# 文档目录（Docs）

本目录用于集中维护 **星光旅舍（Starlight Haven）** 的产品需求、资产规范、实机截图与开发说明。项目总览请查看根目录 [README.md](../README.md)。

## 文档索引

- [../README.md](../README.md) — **项目主页说明**（功能介绍、实机截图、快捷键表与快速启动）
- [requirements.md](./requirements.md) — **完整项目需求文档**（产品目标、功能清单与完成状态、渲染标准与后续规划）
- [asset-credits.md](./asset-credits.md) — **场景第三方素材、许可及扩场与性能预算**（Quaternius、Kenney CC0、原创石家具、验证脚本）
- [local-wardrobe.md](./local-wardrobe.md) — **本地衣柜与原生动作包集成说明**
- [modeling-prompts.md](./modeling-prompts.md) — **3D 建模正交参考图提示词库**

## 实机截图（`docs/screenshots/`）

| 遇境 · 换装与动态喷泉 | 云野 · 浮光晴空 |
| :---: | :---: |
| ![遇境 · 换装与动态喷泉](./screenshots/starlight-home.png) | ![云野 · 浮光晴空](./screenshots/starlight-prairie.png) |

| 筑巢 · 暖光小屋 | 禁阁 · 星河穹顶 |
| :---: | :---: |
| ![筑巢 · 暖光小屋](./screenshots/starlight-nest.png) | ![禁阁 · 星河穹顶](./screenshots/starlight-vault.png) |

## 常用开发命令

```powershell
# 启动本地开发预览服务（默认 http://127.0.0.1:5173/）
npm run dev -- --host 127.0.0.1 --port 5173

# TypeScript 类型检查 + 生产环境打包
npm run build

# 校验场景边界、碰撞净空与 GLB 外链贴图
node scripts/check-scene-bounds.mjs
```
