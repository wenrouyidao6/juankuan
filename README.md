# 梁杰财家属捐款实时追踪站

中文实时追踪站，数据来源为 GoFundMe 原页：
https://www.gofundme.com/f/help-liang-jiecais-family-after-the-brutal-brooklyn-subway

## 文件

- `index.html` — 前端页面。打开时请求同域 `/api/donate`，每 60 秒自动刷新一次，也有手动刷新按钮。请求失败时显示 2026-12-09 01:17 的快照并明确提示非实时。
- `functions/api/donate.js` — Cloudflare Pages Function。后端在服务端抓取 GoFundMe 原页，解析 `__NEXT_DATA__` 里的 `__APOLLO_STATE__`，返回总额、目标、捐款笔数与前 15 名大额捐款。缓存 60 秒，解析失败返回 502。
- 本目录即 GitHub 仓库根目录结构，直接推到 GitHub 即可部署。

## 部署到 Cloudflare Pages（经 GitHub）

1. 在 GitHub 新建一个仓库（例如 `liang-donation-site`），把本目录的全部文件推到 `main` 分支，`index.html` 放在仓库根目录。
2. 用第二个 Cloudflare 账号登录（不要用已被限制登录的第一个账号），进 `Workers & Pages` → `Create` → `Pages` → `Connect to Git`，授权 GitHub，选这个仓库和 `main` 分支。
3. 构建设置：Framework 选 `None`，构建命令留空，输出目录填 `/`，点 `Save and Deploy`。
4. 先打开分配的 `xxx.pages.dev` 地址，确认总额能正常显示、手动刷新可用。
5. 绑域名：进这个 Pages 项目 → `Custom domains` → `Set up a custom domain`，填一个新的子域名，例如 `www.wryd1.ddnsgeek.com` 或 `site.wryd1.ddnsgeek.com`。不要复用已绑给 edgetunnel 的 `edt2.wryd1.ddnsgeek.com`。
6. DNS 在 Cloudflare 时会自动加记录；DNS 在别处时，按 CF 给出的 CNAME 目标去原 DNS 处添加。

## 不会影响订阅后台

新建一个 Pages 项目是独立的：部署、域名、设置都与 edgetunnel 项目分开。只要不改 edgetunnel 项目、不把新站绑到同一个主机名上，订阅后台（`edt2.wryd1.ddnsgeek.com/admin`）就不受影响。

唯一共用的是同一 Cloudflare 账号每天 10 万次 Workers/Pages 请求额度。本站每次打开与每 60 秒刷新各算 1 次后端请求，个人访问量下可忽略。

## 注意事项

- 王嘉尔（Jackson Wang）、刘亦菲（Yifei Liu）等为 GoFundMe 显示署名，本人方暂未确认是否为本人捐款；页面已按此标注，其他姓名同样以原页显示为准。
- 金额均为美元（USD），本站不经手任何捐款，捐款请走 GoFundMe 原页。
- GoFundMe 一旦改版，`functions/api/donate.js` 的解析可能失效，届时页面会显示快照并提示更新失败，需按新页面结构更新解析逻辑。
