# OIDC 发布 workflow 模板

把下面的文件存成 `.github/workflows/publish.yml`，把 `<SCOPE>`、`<NAME>`、`<OWNER>`、
`<REPO>` 换成实际值。模板故意把它当成「安全检查清单」来写：每一步都在失败时给出可读原因。

## 文件

```yaml
name: publish

on:
  push:
    tags:
      - 'v*'
  workflow_dispatch:

permissions:
  contents: read
  id-token: write        # 没有这一行，OIDC 换不到发布凭据

concurrency:
  group: publish-${{ github.ref }}
  cancel-in-progress: false

jobs:
  npm:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Set up Node
        uses: actions/setup-node@v4
        with:
          node-version: '24'
          registry-url: 'https://registry.npmjs.org'

      - name: Check the tag matches package.json
        run: |
          set -euo pipefail
          version="$(node -p "require('./package.json').version")"
          # 只有 tag 上的运行才有可比较的 tag；workflow_dispatch 跑在分支上，
          # GITHUB_REF_NAME 是分支名，无条件比较会把 main 当成 tag 报错。
          if [ "${GITHUB_REF_TYPE}" = "tag" ]; then
            expected="${GITHUB_REF_NAME#v}"
            if [ "$version" != "$expected" ]; then
              echo "tag ${GITHUB_REF_NAME} does not match package.json ${version}"
              exit 1
            fi
          fi
          echo "publishing ${version}"

      - name: Skip if this version is already on npm
        id: check_published
        run: |
          set -euo pipefail
          version="$(node -p "require('./package.json').version")"
          live="$(npm view "<SCOPE>/<NAME>@${version}" version --prefer-online 2>/dev/null || true)"
          if [ "$live" = "$version" ]; then
            echo "<SCOPE>/<NAME>@${version} is already published; nothing to do."
            echo "already_published=true" >> "$GITHUB_OUTPUT"
          else
            echo "already_published=false" >> "$GITHUB_OUTPUT"
          fi

      - name: Run the test suite
        if: steps.check_published.outputs.already_published != 'true'
        run: npm test --if-present

      - name: Show what will be published
        if: steps.check_published.outputs.already_published != 'true'
        run: npm pack --dry-run

      - name: Publish
        if: steps.check_published.outputs.already_published != 'true'
        run: npm publish --access public --provenance

      - name: Verify the release landed
        if: steps.check_published.outputs.already_published != 'true'
        run: |
          set -euo pipefail
          version="$(node -p "require('./package.json').version")"
          for attempt in $(seq 1 20); do
            live="$(npm view "<SCOPE>/<NAME>@${version}" version --prefer-online 2>/dev/null || true)"
            if [ "$live" = "$version" ]; then
              echo "<SCOPE>/<NAME>@${version} is live"
              exit 0
            fi
            echo "attempt ${attempt}/20: registry says '${live:-<missing>}', retrying in 15s"
            sleep 15
          done
          echo "::warning::publish succeeded but registry never reported ${version} within 5 minutes"
          exit 1
```

## 为什么这样写

- **`contents: read` + `id-token: write` 是最小权限**。多给 `packages: write` 之类不会让 OIDC 生效，
  只会扩大攻击面。
- **幂等短路**：tag 重推、手动重跑都不应该报错。已发布的版本无法覆盖，短路比失败更诚实。
- **`npm pack --dry-run` 放在发布前**：registry 上的版本不可删除，出包清单是最后的刹车。
- **末尾的轮询验收**：npm registry 有传播延迟，`npm publish` 退出 0 不代表 `npm view` 立刻能看到。
  直接在 CI 里断言「registry 上确实有」，能把「CI 绿但用户装到旧版」这类问题挡在源头。
- **`--provenance`**：公共仓库 + trusted publishing 会自动生成，显式写出来是给读者看的意图声明。
  私有仓库里加它反而会报错，私有项目请去掉。

## 首次发布的顺序陷阱

trusted publisher 可以在包还不存在时先配（pending 状态），但 pending 配置**有有效期**，
过期未完成首次发布就得重配。反过来，先发布再配 trust 也行，但首次发布就需要路线 B 的人工 OTP。
时间紧就先发一版、再配 trust，别让配置躺在那里过期。
