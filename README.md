# 海南麻将听牌分析器

海南有番麻将的网页学习与复盘工具，支持电脑和手机浏览器。

- 分析普通牌、七对、十三幺，以及副露未填全的合法短手牌。
- 优先识别已成胡牌牌型；未成牌时比较向听数、弃牌和有效进张。
- 展示下一张非花摸牌的进张概率，并区分估算与粗略估算。
- 手机端按万、筒、条、字切换大牌面，支持手牌撤回、快捷导航和网站分享。

网站：[海南麻将听牌分析器](https://hainan-mahjong-analyzer.shui20040214.chatgpt.site/)

## 使用与数据

点击牌面录入手牌，点击已录手牌撤回。副露、场上可见牌、风位和花牌均可补录，用于完善剩余牌数和有番判断。

分析在浏览器内执行。当前没有手牌云端保存或账号同步，刷新页面后需重新录入；也尚不支持完整离线启动。概率按未明确记录的非花牌均匀分布估算，具体玩法以同桌约定为准。

## 本地开发

需要 Node.js >=22.13.0，以及 package.json 指定的 pnpm 版本。

```sh
pnpm install
pnpm dev
```

验证与生产构建：

```sh
pnpm test
pnpm exec tsc --noEmit
pnpm build
```

## 独立静态部署

同一套手机界面与计算代码也可生成不依赖 Sites 登录或服务器运行时的静态网站：

```sh
pnpm build:static
pnpm test:static
pnpm preview:static
```

产物在 `dist-static/`，包括 `index.html`、JavaScript、CSS、计算 Worker 和麻将牌面；上传该目录内的文件到域名根目录。它不是原 Sites 构建的 `dist/client/`，不要混用这两个目录。`preview:static` 仅用于本机检查，不是公网服务器。

以支持静态文件的腾讯云托管产品为例，可使用文件夹或 ZIP 上传。ZIP 的根目录必须直接含 `index.html`。如使用 Git 构建，命令为 `pnpm build:static`、输出目录为 `dist-static`，并使用符合本项目 Node.js 和 pnpm 要求的运行环境。

独立部署准备及验收见 [部署清单](docs/standalone-deployment.md)。生成部署包和推送 GitHub 都不等于已发布；域名、HTTPS 及目标手机网络仍须实际配置与验证。此构建保留本地计算和刷新后重置的行为，不额外增加云数据库或离线缓存。

## 微信小程序

原生微信小程序「琼麻牌效助手」与网站共用算法，不依赖网页嵌入或服务器：

```sh
pnpm build:miniprogram
pnpm test:miniprogram
```

在微信开发者工具导入生成的 `dist-miniprogram/`（不要导入源码目录）；AppID 已配置。ZIP 产物在 `outputs/qiongma-wechat-miniprogram.zip`。目前需继续开发者工具编译和真机验收，尚未上传或正式发布。具体导入步骤、验收及发布边界见 [小程序说明](docs/wechat-miniprogram.md)。

## 主要代码

| 位置 | 用途 |
| --- | --- |
| `app/page.tsx`、`app/globals.css` | 录牌交互、手机与电脑布局 |
| `app/analysis-panel.tsx` | 胡牌、听牌、弃牌与后续打法展示 |
| `lib/hainan-mahjong.ts` | 海南规则及成牌判断 |
| `lib/mahjong-efficiency.ts` | 通用向听与牌效计算 |
| `lib/draw-probability.ts` | 下一张非花摸牌的概率估算 |
| `lib/calculation-runner.ts` | Worker 计算与兼容回退 |
| `tests/` | 规则、牌效、概率及计算回退测试 |
| `public/tiles/` | CC0 麻将牌面素材 |

## 版本与发布

新工作在 `codex/` 分支开发，保留已有 `feature/` 和 `fix/` 历史分支。测试通过后合并到稳定分支，再同步 GitHub 并发布。当前本地稳定分支为 `master`，GitHub 稳定分支为 `main`。

GitHub 仓库保持私有。原 Sites 网站的访问权限和发布由 Sites 独立管理，推送 GitHub 不会自动发布该站点；`.openai/hosting.json` 保留现有 Site 身份。腾讯云 EdgeOne 已连接 `codex/standalone-static-web` 分支，推送该分支可能自动触发独立静态网站部署，两条发布流程不要混用。

发布记录见 [CHANGELOG.md](CHANGELOG.md)。回退时保留提交历史，生成回退提交并重新构建部署；仅回退本地代码不会改变线上网站。

牌面素材：[FluffyStuff/riichi-mahjong-tiles](https://github.com/FluffyStuff/riichi-mahjong-tiles)，CC0，许可见 `public/tiles/LICENSE.md`。
