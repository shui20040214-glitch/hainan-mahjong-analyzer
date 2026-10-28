# 独立网站部署清单

当前状态：已连接腾讯云 EdgeOne Git 项目，首次部署在 Vite 编译成功后因误加载 Next.js 适配器失败；本次修复需由新一轮云端部署确认。尚未购买域名或付费资源，原 Sites 网站不因该分支自动改变。

## 项目产物

- 执行 `pnpm build:static`，将 `dist-static/` 的内容上传到网站根目录。
- 静态首页、脚本、样式、计算 Worker、全部牌面都在同一站点内，不需要运行 Node.js 服务或连接业务数据库。
- 使用 HTTPS；首页建议短缓存或重新验证，带内容哈希的 `assets/` 文件可长期缓存。
- 本应用只有首页，页面内导航是锚点，不需要将不存在的 JS/Worker 请求重写成 HTML。
- 保留 `tiles/LICENSE.md`。ZIP 根目录直接包含 `index.html`，不套额外的 `dist-static/` 文件夹。
- 若需要 GitHub 提交后自动部署，首次创建项目应选择“导入 Git 仓库”。EdgeOne 的“直接上传”项目目前不能直接切换到 Git 集成，之后需要新建 Git 项目。ZIP 适用于手动版本发布，不自动跟随 GitHub 更新。
- EdgeOne 创建页使用 Vite 预设、根目录 `./`、生产分支 `codex/standalone-static-web`。仓库内的 `edgeone.json` 固定平台预装的 Node.js 24.5.0、锁文件安装、`pnpm build:static` 及 `dist-static` 输出目录，避免使用不满足本项目要求的旧版 Node.js。

## Next.js 适配器误识别排查

首次部署 `dp022jswosuc` 的 Vite 构建已成功，但自动加载的 `@edgeone/opennextjs-pages` 随后查找 `.next/required-server-files.json` 并报错。独立网站不生成也不需要这个 Next.js 服务端文件。

核对 [EdgeOne CLI 1.6.47 公开源码](https://unpkg.com/edgeone@1.6.47/edgeone-dist/cli.js)，其插件检测会把根目录存在 `next.config.ts`、`next.config.js` 或 `next.config.mjs` 判为 Next.js，独立于控制台的 Vite 预设。因此移除原来只包含空对象的 `next.config.ts`，Vinext 保持默认配置；不伪造 `.next` 文件，也不改麻将算法。云端实际 CLI 版本未知，仍以重新部署日志验证修复效果。

`pnpm test:static` 会检查误识别文件和直接 Next.js 依赖没有被重新引入。如果以后原 Sites 构建需要非默认配置，应在 Vinext 配置中显式传入，避免再次引入根目录 `next.config.*`。

重新部署使用修复后的新提交，不重跑失败记录的旧提交。构建日志应不再加载 OpenNext 插件，最终须显示“部署成功”；仅 Vite 编译成功不代表发布完成。

## 已选区域与预算

核实日期：2026-10-28。用户已选择“全球可用区（含中国大陆）”，同时仍希望尽量免费或每年不超过 100 元。目前未授权购买域名或付费资源。

先使用腾讯云 EdgeOne Pages/Makers 当前免费版部署并通过临时预览验证。网页计算在客户端执行，暂不需要云函数、云数据库或常驻服务器。正式使用自有域名前须完成 ICP 备案；域名和满足备案条件的资源总成本尚未确认，不能承诺这一大陆区域方案必定在每年 100 元以内。

在购买前依次确认：

1. 确认当前账号使用免费方案，并按用户选择设置“全球可用区（含中国大陆）”。
2. 确认免费方案支持绑定自有域名，并核对 ICP 备案的接入条件及所需云资源，避免把账号实名认证当作网站备案。
3. 核对普通域名的可注册状态、首年价格、续费价格和备案相关资源成本；总价符合用户预算并获同意后再购买。不要购买溢价域名或附带套餐。
4. 绑定域名及 HTTPS 后，在用户手机的微信、系统浏览器、Wi-Fi 和移动数据上实际验收。

默认预览域名有访问区域或时效限制，不作为长期对外分享地址。免费配额及价格也可能调整；部署成功不代表完成备案或手机网络验收。

官方依据：

- [免费版用量及限制](https://pages.edgeone.ai/document/limits-and-quotas)
- [区域与域名要求](https://pages.edgeone.ai/document/domain-overview)
- [腾讯云域名续费价格](https://buy.cloud.tencent.com/domain/price?type=renew)

## 发布前验收

- 本地执行 `pnpm test`、`pnpm exec tsc --noEmit`、`pnpm build:static`、`pnpm test:static`。
- 无登录的手机浏览器可载入所有牌面，点选、撤回、切换花色、清空确认和分享可用。
- 8 张牌效示例优先打九筒，33 张有效进张，概率约 25.8%。
- 听牌示例显示三筒、六筒；成牌示例优先提示已成牌。
- Worker 加载成功；若浏览器不支持 Worker，仍使用已有本地回退计算。
- 记录最终域名、Git 提交和平台部署版本。复测通过前不将新网址标为已验收上线。

## 版本与回退

当前准备分支为 `codex/standalone-static-web`，稳定分支保留原版本。实际发布后记录平台版本；需要回退时从已确认的提交重新构建并部署，保留 Git 历史。域名解析变更与代码回退是独立步骤。
