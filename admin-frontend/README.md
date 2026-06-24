# 哪吒监控 · 管理前端

> 基于 [nezhahq/admin-frontend](https://github.com/nezhahq/admin-frontend) 的二次开发。

## 二次开发新增/修改

### 新增文件

| 文件 | 说明 |
|------|------|
| `src/api/monitor.ts` | 监控 API 客户端（Web/TCP Monitor + History 完整类型定义） |
| `src/routes/web-monitor.tsx` | Web 监控列表页（TanStack Table，双分组列 + 标签列） |
| `src/routes/tcp-monitor.tsx` | TCP 监控列表页（TanStack Table，双分组列 + 标签列） |
| `src/components/web-monitor.tsx` | Web 监控创建/编辑表单 Dialog（含通知组/触发任务/标签） |
| `src/components/tcp-monitor.tsx` | TCP 监控创建/编辑表单 Dialog（含通知组/触发任务/标签） |
| `src/components/monitor-history.tsx` | 历史数据查看 Dialog（含 SVG 延迟折线图） |

### 修改文件

| 文件 | 修改内容 |
|------|----------|
| `src/api/api-tokens.ts` | SCOPE_OPTIONS 添加 6 个监控 scope + 2 个通配符 |
| `src/components/server-group.tsx` | 重写：修复表单保存问题 + 分组标题国际化 + 类型安全 |
| `src/routes/root.tsx` | 移动端 `overflow-x-auto` 横向滚动支持 |
| `src/locales/zh-CN/translation.json` | 新增 EditWebGroup、CreateWebGroup、EditTCPGroup、CreateTCPGroup |
| `src/locales/en/translation.json` | 新增 EditWebGroup、CreateWebGroup、EditTCPGroup、CreateTCPGroup |

---

## ⚠️ 关键约束与注意事项

### 1. 分组编辑弹窗
Web 和 TCP 分组共用 `server-group.tsx` 组件，通过 `category1` 字段和国际化 key 区分：
- Web: `category1 = "business"` 或 `"function"`，标题用 `CreateWebGroup`/`EditWebGroup`
- TCP: `category1 = "region"` 或 `"device_type"`，标题用 `CreateTCPGroup`/`EditTCPGroup`

### 2. 表单类型安全
`react-hook-form` + `zodResolver` 在 `tsc -b` 模式下可能有类型推断兼容问题。如遇编译错误，参考 `tcp-monitor.tsx` 的做法使用 `as any` 类型断言。

### 3. 分组列拆分
列表页的分组列按类型拆为独立列，带颜色标识：
- TCP 区域（`region`）→ 蓝色 PillBadge
- TCP 设备类型（`device_type`）→ 紫色 PillBadge
- Web 业务（`business`）→ 琥珀色 PillBadge
- Web 功能（`function`）→ 翡翠色 PillBadge

### 4. 移动端适配
- `root.tsx` 内容容器需 `overflow-x-auto px-2 sm:px-0` 确保移动端可横向滚动
- NavTabs 需有 `sm:` 响应式断点适配小屏

### 5. 构建产物
构建产物输出到 `dist/`，Go 后端通过 `//go:embed` 嵌入 `cmd/dashboard/admin-dist/`。

---

## 开发指南

### 生成 API 类型

```bash
npx swagger-typescript-api -p http://localhost:8008/swagger/doc.json -o ./src/types -n api.ts --no-client --union-enums
```

### 本地开发

```bash
npm install
npm run dev        # Vite 开发服务器
```

### 构建

```bash
npm run build      # 输出到 dist/
```

---

## E2E 测试

Playwright 测试套件位于 `tests/e2e/`。

### 本地运行

```bash
npm run e2e:install   # 安装浏览器（仅首次）
npm run e2e            # 运行 E2E（自动启动 Vite）
npm run e2e -- --ui    # 交互式调试
```

### 复用运行中的服务

```bash
E2E_SKIP_WEBSERVER=1 E2E_BASE_URL=http://localhost:5173 npm run e2e
```

### CI 失败排查

CI 工作流上传两个产物：
- `playwright-report` — HTML 报告，本地打开 `index.html`
- `dashboard-log` — 后端完整 stdout/stderr
