---
name: publishing-npm-package
description: Publishes an npm package end to end and verifies it really landed on the registry — scoped naming, version bump, OIDC trusted publishing from GitHub Actions, and the manual staged-publish fallback when CI is not available. Use whenever the user wants to 发布 npm 包, 发包到 npm, publish/release a package or a version, set up trusted publishing or a publish workflow, or asks why npm publish failed with E404, EOTP, E403, "could not be found or you do not have permission", or a second-factor challenge. Also use it when a publish appears to succeed but the version is missing, or when a one-time-password / security-key prompt blocks an agent from finishing a publish.
compatibility: Node.js with npm 9+ (npm 11 recommended for staged publishing and `npm trust`). Windows, macOS and Linux. The bundled 2FA helper needs Node 18+ for global fetch.
---

# 发布 npm 包

发一个包到 npm，并且**确认它真的在 registry 上**。这个流程的坑几乎都不在执行命令，
而在「npm 说失败但其实不是你想的那个原因」。先分清走哪条路。

## 何时用

- 用户说「发布 / 发包 / 上线 / publish / release / 发个版本」。
- 想配 GitHub Actions 自动发布、trusted publisher、`--provenance`。
- `npm publish` 报错，尤其是 E404 / E403 / EOTP 或出现安全密钥（WebAuthn）验证链接。
- 看起来发布成功，但 `npm view` 里没有那个版本。

## 先选路线

```
有 GitHub 仓库 + 有权限改仓库设置？
├── 是 → 路线 A：OIDC 可信发布（一次性配置，之后推 tag 即发布）。推荐。
└── 否 → 路线 B：本地手动发布（staged publish + 人工二次验证）。
```

路线 A 配好之后永不再需要 OTP，是唯一能让 agent 全程无人值守的发版方式。
路线 B 每个人工确认步骤都得人来点，agent 只能准备和收尾。

## 第 0 步：发布前必查

这几项任一没定，后面所有报错都会指向错误的方向。

1. **包名是否可用。** `npm view <name> version` 返回版本 → 已被占用，不能发。
   返回 E404 → 名字空着，可以用。**注意这里也是 404**：查可用性时 404 是好消息，
   发布时报 404 才是坏消息，别把两者混为一谈。
   无作用域名（`my-tool`）抢手且常被占；被占时**直接换作用域名 `@<user>/<name>`**，
   不要试图联系占用者，也不要为了绕开而改成奇怪的名字。
2. **名字里带不带 scope，决定首次发布的参数。** 作用域包首次发布必须 `--access public`，
   否则默认私有、发布失败或需要付费组织。
3. **`package.json` 的 `name` 必须与你要发的名字完全一致**，包括 scope。
4. **`files` 字段（或 `.npmignore`）是否只包含了该发的文件。** 发布前用
   `npm pack --dry-run` 看清单，别等发完再后悔——registry 上的版本**不能覆盖、不能删除**。
5. **node_modules / 本地路径 / 密钥不能进包。** 用 `npm pack --dry-run` 逐行看。

## 第 0.5 步：版本号

- 已被占用的版本号无法重发。`npm view <name> versions --json` 确认目标版本不存在。
- 每次发布都必须 bump：patch 修 bug、minor 加功能、major 破坏兼容。
- 若用 git tag 触发 CI，**tag 必须与 `package.json` 的 version 一致**，CI 里做这个断言，
  否则会出现「打了 tag 但发的是旧版本」这种最难查的错。

## 路线 A：OIDC 可信发布（推荐）

原理：npm 信任某个 GitHub 仓库的某个 workflow 文件，该 workflow 用 GitHub 的 OIDC token
换取一次性发布权限。仓库里不存任何长期密钥，也没有 OTP。

1. **让人类配一次 trusted publisher**（agent 通常做不了，见下方「为什么 agent 配不了」）。
   npm 网页 → 包页面 → Settings → Trusted Publisher：
   Provider `GitHub Actions`、Owner、Repository、Workflow filename（**只要文件名**，
   如 `publish.yml`）、Environment（不用就留空）、勾上 npm publish。
   保存时会要求一次安全密钥确认。
2. **把 workflow 放进 `.github/workflows/publish.yml`**，模板见
   [references/oidc-workflow.md](references/oidc-workflow.md)。关键点：
   - `permissions: id-token: write` 与 `contents: read`，缺 `id-token` 就拿不到 OIDC token。
   - 触发用 tag（`v*`）；同时保留 `workflow_dispatch` 便于演练。
   - **tag 校验必须判断 `GITHUB_REF_TYPE == "tag"`**，否则手动触发时
     `GITHUB_REF_NAME` 是分支名，会误报 "tag main does not match package.json"。
3. **发版：bump version → 提交 → `git tag -a vX.Y.Z` → push tag。**
   CI 跑完看 `Publish` 与 `Verify the release landed` 两个步骤是否都真的执行了
   （被 `if:` 跳过的步骤不算成功）。
4. **验收（别信 CI 的绿勾）：** `npm view <name>@<version> version dist.integrity`，
   再看 `npm view <name> dist-tags` 的 `latest` 是否指向新版本。

### 为什么 agent 配不了 trusted publisher

配置 trust 和「批准暂存发布」都属于账户身份变更，npm 要求**人类用安全密钥当场确认**：

- 带 2FA 绕过的 granular token 会被明确拒绝：
  `E403 Granular access tokens that bypass two-factor authentication may not perform this action`；
  权限再宽的 token 也只是把 E403 换成 EOTP，仍然过不去。
- 验证器 App 的 6 位 TOTP 对 WebAuthn 账户**无效**，会一直 EOTP。

所以：agent 负责准备好命令和链接、驱动轮询、拿到一次性 token 后立刻重跑命令；
最后那一下必须是人。用 `scripts/npm-with-2fa.cjs` 把这个往返做成可自动化的形式：

```bash
node scripts/npm-with-2fa.cjs -- trust github @scope/pkg --file publish.yml --repo owner/repo --allow-publish
node scripts/npm-with-2fa.cjs -- stage approve <stage-id>
```

脚本会打印 `AUTH_URL=`，人类在 4 分钟内打开并确认，脚本取到 token 后自动加 `--otp=` 重跑。
超时退出码是 3，`npm` 本身失败是 1——**把这两种情况分开报告给用户**，别把超时说成发布失败。

## 路线 B：本地手动发布

没有 CI 时的可靠路径是「先暂存、后批准」，因为**暂存不需要二次验证**：

```bash
npm stage publish . --access public --provenance=false
npm stage approve <stage-id>     # 这一步要 OTP
npm stage list                   # 确认队列已空
```

要点：

- 用 `npm stage publish`，**不是 `npm publish --stage`**（后者只是把 `--stage` 当未知配置项忽略，
  实际会走老路径并卡在 OTP）。
- 暂存后的 tarball 会保留，可 `npm stage download` 下来先自检；
  不要了用 `npm stage reject <stage-id>`（也要 OTP）。
- 想省掉人工确认，仍然回到路线 A。

## 验收（任何路线都必须做）

registry 是唯一事实来源，CI 绿勾、命令退出码、终端里的成功文案都可能骗人。

```bash
npm view <name> versions --json      # 目标版本在列表里
npm view <name> dist-tags --json     # latest 指向新版本
npm view <name>@<version> dist.tarball dist.integrity
```

再下载发布出来的 tarball 解包抽查：文件数量对不对、关键文件是不是新内容、
`package.json` 的中文描述有没有乱码（PowerShell 的 `Get-Content` 读 UTF-8 会显示 mojibake，
用 node 读）。同时确认旧代码真的没了（例如已删除的功能字符串命中 0 次）。

用 OIDC 走通的那次，`npm view <name> dist.integrity` 这类字段之外还应看到 provenance
（SLSA attestation）——没有它说明发布没经过 trusted publishing，可能是有人手工发的。

## 常见坑

完整错误码对照见 [references/troubleshooting.md](references/troubleshooting.md)。最贵的几个：

| 现象 | 真实原因 |
|------|----------|
| `E404 ... could not be found or you do not have permission` | 多半**不是**包名错，而是没有发布权限（trusted publisher 没配、scope 不属于你）。npm 故意用 404 掩盖 403 |
| `EOTP` | 需要 WebAuthn 安全密钥。TOTP App 的 6 位码对这类账户无效 |
| `E403 ... may not perform this action` | 用了绕过 2FA 的 granular token 做身份变更 |
| 认证链接打开 404 / 过期 | 挑战约 3–5 分钟就失效，必须当场点；重新触发一次即可 |
| 轮询 done 接口被 403 | `retry-after` 单位是**秒**，按毫秒轮询等于打爆接口 |
| `--userconfig` 报未知参数 | `npm trust` 不吃这个参数，用环境变量 `NPM_CONFIG_USERCONFIG` |
| 发布成功但版本不存在 | 只是暂存了，还没 approve |

## 收尾

- 一次性凭据（OTP token、临时 npmrc、临时脚本）**用完即删**，并确认没有落进仓库：
  在仓库里 grep token 前缀应为 0 命中。
- 公开仓库的文档里**不要写 token 前缀、账户邮箱、内部绝对路径**；发布流程文档只写
  命令与判断依据。
- 把这次实际用的命令、版本、时间、验证结果记进仓库的发布记录，下次发版直接照抄。
