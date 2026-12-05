# npm 发布错误对照表

按「npm 说了什么」查，不看它暗示了什么。npm 的错误信息经常保护性地说谎。

## E404 / "could not be found or you do not have permission to access it"

```
npm error code E404
npm error 404 Not Found - PUT https://registry.npmjs.org/@scope%2fpkg - Not found
npm error 404  The requested resource 'pkg@1.2.0' could not be found or you do not have permission to access it.
```

**这是 npm 把「无权发布」伪装成 404。** 判定顺序：

1. 这个 scope 属于你吗？`npm whoami` 只是确认登录身份，不代表对该 scope 有写权限。
2. 目标包配了 trusted publisher 吗？如果配了而 workflow/owner/repo 任一不匹配，同样 404。
3. 真的拼错包名了吗？（最少见，但也要排除）

**不要**因为 404 去改包名或建新 scope——那会掩盖真正的问题。

## EOTP / one-time password

```
npm error code EOTP
npm error This operation requires a one-time password from your authenticator.
```

账户开了 `auth-and-writes` 且用 WebAuthn 安全密钥时：

- 验证器 App 的 6 位 TOTP **无效**，会一直 EOTP。它只对配置了 TOTP 的账户有效。
- 终端交互式 OTP 需要人对着 `AUTH_URL` 点确认，agent 无法代替。
- 正确姿势：拿 `AUTH_URL` 给人 → 人确认 → agent 轮询配套的 `doneUrl` 取一次性 token
  → 立刻用 `--otp=<token>` 重跑原命令。见 `scripts/npm-with-2fa.cjs`。

`AUTH_URL` 只在 `--json` 输出里是明文；普通输出会把 authUrl/doneUrl 打码成 `***`。
URL 形如 `https://www.npmjs.com/auth/cli/<uuid>`（**不是** `/login/<uuid>`，后者必 404）。

## E403 "may not perform this action"

```
npm error code E403
npm error 403 Forbidden - POST https://registry.npmjs.org/-/package/@scope%2fpkg/trust
npm error Granular access tokens that bypass two-factor authentication may not perform this action
```

用「绕过 2FA」的 granular token 去做身份变更（配 trusted publisher、批准/拒绝暂存发布）被拒。
换成权限更大的同类 token 只会把 E403 变成 EOTP，仍然过不去——**这类操作只能人用安全密钥做**。

## done 接口 403 / forbidden

轮询 `https://registry.npmjs.org/-/v1/done?authId=<uuid>` 时被 403，几乎总是轮询太快。

`retry-after` 响应头单位是**秒**，不是毫秒。npm 自己的实现是：

```js
const retry = +res.headers.get('retry-after') * 1000
```

按毫秒解释会变成每 3ms 一次请求，直接被限流。稳妥写法：

```js
const raw = Number(res.headers.get('retry-after') || 3)
const seconds = Number.isFinite(raw) && raw > 0 ? raw : 3
await sleep(seconds * 1000)
```

## 认证链接打开是 404 / `Invalid or Expired Token`

挑战有效期只有几分钟（实测约 3–5 分钟），且**一次性**。人拿到链接太晚就必然过期。
重新触发一次操作拿新链接即可，不要复用旧 URL。

## `npm trust` 报未知参数

```
npm error Unknown option: userconfig
```

`npm trust` 不接受 `--userconfig`，把它当成了多余的位置参数。改用环境变量：

```bash
NPM_CONFIG_USERCONFIG=/path/to/npmrc npm trust github @scope/pkg --file publish.yml --repo owner/repo --allow-publish
```

## 发布成功但版本不存在

`npm stage publish` 只是**暂存**，tarball 存在但对外不可见。必须 `npm stage approve <id>`
（要 OTP）才真正发布。`npm stage list` 应为空才说明队列清空了。

反过来，`npm publish --stage` 是**错误用法**：npm 把 `--stage` 当成未知配置项忽略并给出 warning，
然后走普通发布路径，卡在 OTP 上让人误以为「staged 也要 OTP」。

## 版本已被占用 / 想撤回

registry 上的已发布版本**不可覆盖、不可删除**（超过 72 小时更是彻底不可撤回）。
唯一的补救是发下一个 patch 版本，并在 README 或 issue 里说明上一版的问题。
所以发布前的 `npm pack --dry-run` 与本地测试不是形式主义。

## 其他环境性坑

| 现象 | 原因 / 处理 |
|------|-------------|
| `Unknown command: "pm"` | shell 把 `npm` 解析错了（某些 Windows 环境）。用 npm 的绝对路径调用 |
| 中文描述在终端显示乱码 | 是终端编码问题，不是包里真的坏了。用 node 以 UTF-8 读 `package.json` 复核 |
| `npm.exe : npm notice ...` 红色报错 | PowerShell 把 stderr 当异常，看退出码与 JSON 输出，别被颜色骗 |
| registry 传播延迟 | `npm view --prefer-online` 仍可能是旧值，CI 里做带退避的轮询断言 |
| 私有仓库加 `--provenance` 失败 | provenance 需要公开仓库与 OIDC，私有项目去掉该参数 |
