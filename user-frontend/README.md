# 哪吒监控 · 用户前端

> 基于 [hamster1963/nezha-dash](https://github.com/hamster1963/nezha-dash) 的二次开发，作为哪吒监控的默认用户前端。

## 二次开发新增/修改

### 新增文件

| 文件 | 说明 |
|------|------|
| `src/pages/Monitor.tsx` | 监控状态总览页，卡片式布局，30 秒自动刷新 |

### 修改文件

| 文件 | 修改内容 |
|------|----------|
| `src/App.tsx` | 添加 `/monitor` 路由注册 |
| `src/pages/TCPMonitor.tsx` | 修复 `category2`→`category1` 字段；卡片布局重构（分组纯色文字底部 + 标签带边框徽章，分两行） |
| `src/pages/WebMonitor.tsx` | 修复 `category2`→`category1` 字段；卡片布局重构（同上） |
| `src/lib/nezha-api.ts` | 添加监控相关 API 函数（fetchTCPMonitors、fetchWebMonitors 等） |
| `src/types/nezha-api.ts` | 添加监控相关 TypeScript 类型定义 |
| `src/components/Header.tsx` | 移除多余的"服务监控"导航链接 |
| `src/components/NavTabs.tsx` | 添加移动端响应式尺寸（`sm:px-4 sm:py-2 sm:text-sm`） |

---

## ⚠️ 关键约束与注意事项

### 1. 分组字段名
分组数据从 Server Group 的 `category1` 字段读取，**不是** `category2`。

### 2. 分组类型体系
- TCP: `category1 = "region"`（区域）或 `"device_type"`（设备类型）
- Web: `category1 = "business"`（业务）或 `"function"`（功能）

### 3. 卡片布局规范
卡片底部分为两行：
- **第一行**：分组名称，纯色文字，无边框（根据分组类型用不同颜色区分）
- **第二行**：标签列表，带边框和背景色的 badge 样式

### 4. 移动端适配
- `NavTabs` 组件必须包含 `sm:` 响应式断点：移动端用 `px-2.5 py-1.5 text-xs`，桌面端用 `sm:px-4 sm:py-2 sm:text-sm`
- 确保移动端能完整展示导航菜单

### 5. 路由白名单
新增页面需要在后端 `cmd/dashboard/controller/controller.go` 的 `frontendPageUrlRegistry` 中注册，否则 404。

### 6. 构建产物
构建产物输出到 `dist/`，Go 后端通过 `//go:embed` 嵌入 `cmd/dashboard/user-dist/`。`config.yaml` 中 `user_template` 字段需与实际目录名一致。

---

## 开发指南

### 本地开发

```bash
npm install
npm run dev        # Vite 开发服务器
```

### 构建

```bash
npm run build      # 输出到 dist/
```

在使用 Go embed 之前，需要先构建前端并将 `dist/` 内容复制到 `nezha/cmd/dashboard/user-dist/`。

---

## 上游文档

项目问题与意见请移步 https://github.com/hamster1963/nezha-dash
