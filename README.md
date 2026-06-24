# 哪吒监控 · 二次开发版

基于 [Nezha Monitoring](https://github.com/nezhahq/nezha) v0.x 的二次开发，在原项目基础上新增 **Web 服务监控** 和 **TCP 设备监控** 功能模块。

---

## 新增功能概览

### 1. Web 服务监控（HTTP/HTTPS）

- 对指定 URL 发起周期性 HTTP 探测，记录响应延迟与可达状态
- 支持自定义请求头、HTTP Method、Expected Status Code
- 支持覆盖范围配置：CoverAll（排除指定服务器）或 CoverIgnoreAll（仅指定服务器）
- 支持双模探测：`active` 模式（Dashboard 直发）和 `agent` 模式（gRPC 下发 Agent）

### 2. TCP 端口监控

- 对指定 Host:Port 发起周期性 TCP 拨测，判断端口可达性
- 与 Web 监控共用覆盖范围（Cover）语义
- 支持 ICMP Ping 探测作为补充

### 3. 分组归类

- Web 和 TCP 监控通过 `group_ids` 字段关联原有服务器分组（Server Group）
- 分组类型体系：TCP `region`(区域) / `device_type`(设备类型)；Web `business`(业务) / `function`(功能)
- 列表支持双分组筛选（AND 逻辑，两个下拉框按分组类型拆分）

### 4. 历史数据与可视化

- 每次探测结果写入 `MonitorHistory` 表（保留 30 天，自动清理）
- 管理后台提供历史查看 Dialog，包含：
  - 每个服务器的可用率统计（绿 ≥ 95%、黄 ≥ 70%、红 < 70%）
  - 平均延迟、成功/失败次数
  - 内嵌 SVG 折线图展示延迟趋势，红色圆点标记失败点

### 5. 告警通知

- 通过通知组选择器关联告警规则
- 支持故障/恢复触发任务（Fail/Recover Trigger Tasks）
- 通知占位符体系扩展：`#WEB.GROUPS#`、`#WEB.GROUPTYPES#`、`#WEB.TAGS#`、`#TCP.GROUPS#`、`#TCP.GROUPTYPES#`、`#TCP.TAGS#`

### 6. 用户前端监控视图

- 用户登录后可在监控页面查看所有 Web/TCP 监控实时状态
- 卡片式布局，30 秒自动刷新
- 卡片底部展示分组名（纯色文字）和标签（带边框徽章），分成两行

### 7. API Token 权限扩展

- 新增 8 个监控相关 scope：`nezha:web-monitor:*`、`nezha:tcp-monitor:*`
- 支持细粒度 read/write/delete 权限控制

---

## 项目结构

```
.
├── nezha/                          # 后端 (Go)
│   ├── cmd/dashboard/controller/
│   │   ├── monitor.go              # [新增] 监控 CRUD + 历史查询控制器
│   │   └── controller.go           # [修改] 路由注册 + 前端 URL 白名单
│   ├── model/
│   │   ├── monitor.go              # [新增] WebMonitor/TCPMonitor/MonitorHistory 模型
│   │   ├── api_token.go            # [修改] AllScopes 通配符 + 6 个监控 scope
│   │   ├── notification.go         # [修改] NotificationServerBundle 扩展监控字段
│   │   └── service_history_api.go  # [修改] DataPoint 共用
│   └── service/
│       ├── singleton/
│       │   ├── monitorsentinel.go  # [新增] 探测调度引擎 + 告警
│       │   ├── singleton.go        # [修改] 初始化 + MonitorHistory 30天清理
│       │   └── notification.go     # [修改] getGroupTypes() + 监控通知字段填充
│       └── rpc/nezha.go            # [修改] 结果路由：MonitorSentinel 先于 ServiceSentinel
│
├── admin-frontend/                 # 管理前端 (React + shadcn/ui)
│   └── src/
│       ├── api/
│       │   ├── monitor.ts          # [新增] 监控 API 客户端（完整类型定义）
│       │   └── api-tokens.ts       # [修改] SCOPE_OPTIONS 添加监控 scope
│       ├── routes/
│       │   ├── web-monitor.tsx     # [新增] Web 监控列表（TanStack Table，双分组列 + 标签列）
│       │   ├── tcp-monitor.tsx     # [新增] TCP 监控列表（双分组列 + 标签列）
│       │   └── root.tsx            # [修改] 移动端横向滚动支持
│       ├── components/
│       │   ├── web-monitor.tsx     # [新增] Web 监控创建/编辑表单 Dialog（含通知组/触发任务）
│       │   ├── tcp-monitor.tsx     # [新增] TCP 监控创建/编辑表单 Dialog（含通知组/触发任务）
│       │   ├── monitor-history.tsx # [新增] 历史数据查看 Dialog（含 SVG 延迟趋势图）
│       │   └── server-group.tsx    # [修改] 重写：修复表单保存 + 分组标题本地化
│       └── locales/                # [修改] 中英文翻译补充
│
└── user-frontend/                  # 用户前端 (React + TanStack Query)
    └── src/
        ├── App.tsx                 # [修改] 路由注册
        ├── pages/
        │   ├── Monitor.tsx         # [新增] 监控状态总览页
        │   ├── TCPMonitor.tsx      # [修改] category1 字段修复 + 卡片布局重构
        │   └── WebMonitor.tsx      # [修改] category1 字段修复 + 卡片布局重构
        ├── lib/nezha-api.ts        # [修改] 监控 API 函数
        ├── types/nezha-api.ts      # [修改] 监控类型定义
        └── components/
            ├── Header.tsx          # [修改] 导航链接调整
            └── NavTabs.tsx         # [修改] 移动端响应式适配
```

---

## 关键设计决策

| 决策 | 说明 |
|------|------|
| **Task ID 隔离** | MonitorSentinel 探测任务 ID 统一加偏移量 `10,000,000`，避免与 ServiceSentinel 的任务 ID 碰撞 |
| **结果路由优先级** | `MonitorSentinel.HandleResult()` 在 `ServiceSentinel.Dispatch()` 之前调用，确保监控结果先行匹配 |
| **DataPoint 共用** | 复用原有 `DataPoint` 结构体（JSON: `ts/delay/status`），不新建独立类型 |
| **分组体系** | TCP/Web 监控直接使用原有 server group（`group_ids` 字段），不另建 monitor_group 表 |
| **分组类型** | TCP 用 `category1` 存 `region`/`device_type`；Web 用 `category1` 存 `business`/`function` |
| **双分组筛选** | 列表 API 支持 `group_id` + `group_id2` 两个查询参数（AND 逻辑，LIKE 匹配 JSON 数组） |
| **覆盖范围语义** | `CoverAll(0)` = 探测全部并排除指定服务器；`CoverIgnoreAll(1)` = 仅探测指定服务器 |
| **通知组默认值** | `notification_group_id = 0` 表示不发送通知 |
| **历史数据保留** | MonitorHistory 保留 30 天，通过 `CleanMonitorHistory()` 定期清理 |
| **用户前端权限** | GET 端点放入 `optionalAuth` 路由组，登录用户即可查看监控状态 |
| **双模探测** | `MonitorProbeMode`：`"active"` = Dashboard 直发探测（不依赖 Agent）；`"agent"` = gRPC 下发 |
| **Agent 约束** | nezha-agent `TaskTypeHTTPGet` 只接受纯 URL，POST/自定义Header/Body/Timeout 需 Agent 配合改造 |
| **TCP Port 约束** | Port > 0 才发出探测，前端表单 `min(1)` 强制输入 |

---

## 已修复问题清单

### 一、首次全面审查修复（第一轮）

| # | 问题 | 严重度 | 修复方式 |
|---|------|:------:|----------|
| #1 | SCOPE_OPTIONS 缺少监控 scope | 🟡 中 | 添加 12 个 web-monitor/tcp-monitor/monitor-group scope |
| #2 | DataPoint JSON 字段不匹配（前端 `timestamp/latency` vs 后端 `ts/delay`） | 🟡 中 | 前端接口改为 `ts: number / delay: number` |
| #3 | 历史数据无 UI 展示 | 🟡 中 | 创建 MonitorHistoryDialog 组件，含 SVG 折线图 |
| #4 | 触发任务 UI 未实现 | 🟡 中 | 添加 enable_trigger_task 开关 + fail/recover MultiSelect |
| #5 | 通知组选择器缺失 — 告警无法发送 | 🔴 高 | 在 Web/TCP 表单中添加通知组 Select 组件，默认值 0 = 不发送 |
| #6 | MonitorHistory 无清理机制 | 🟡 中 | CleanMonitorHistory 新增 30 天清理 |
| #7 | AllScopes 通配符不完整 | 🟢 低 | 添加 3 个监控通配符 |
| #8 | 用户前端无监控功能 | 🟢 低 | 创建 Monitor 页面 + 后端路由 + 导航入口 |
| #9 | 探测任务 ID 冲突风险（MonitorSentinel 与 ServiceSentinel 共用 TaskType） | 🟡 中 | 添加 monitorTaskIDOffset(10M) 偏移量隔离 |

### 二、功能完善修复（第二轮）

| # | 问题 | 严重度 | 修复方式 |
|---|------|:------:|----------|
| #10 | TCP/Web 通知占位符缺少分组类型 | 🟡 中 | 新增 `#WEB.GROUPTYPES#`、`#TCP.GROUPTYPES#`、`#WEB.TAGS#`、`#TCP.TAGS#` 占位符 |
| #11 | 用户前端卡片分组名不显示 | 🟡 中 | 修复 `category2` → `category1` 字段名错误 |
| #12 | 用户前端卡片分组缺少类型标签 | 🟢 低 | 分组名加类型标注，搜索筛选分两行 |
| #13 | 管理后台 Web/TCP 分组编辑弹窗标题错误 | 🔴 高 | 新增 `EditWebGroup`、`CreateWebGroup` 等国际化 key；重写 `server-group.tsx` |
| #14 | 管理后台分组编辑保存无响应 | 🔴 高 | 重写 `server-group.tsx`：修复 `zodResolver` 类型推断、添加 `onValidationError`、修复 `DialogHeader` 层级 |
| #15 | 管理后台分组列表未按类型拆分 | 🟡 中 | Web 列表分"业务"+"功能"两列；TCP 列表分"区域"+"设备类型"两列 |
| #16 | 标签添加后不在列表和编辑中显示 | 🔴 高 | Controller 中 `createWebMonitor` 等 4 个函数补充 `m.Tags = mf.Tags` |
| #17 | 用户前端 404 | 🔴 高 | ①路由白名单添加 `/web-monitor`、`/tcp-monitor` ②`config.yaml` 模板名 `nazhua-dist` → `user-dist` |
| #18 | 用户前端 Header 多余导航链接 | 🟢 低 | 移除"服务监控"导航链接 |
| #19 | 用户前端卡片分组标签样式 | 🟡 中 | 分组改为纯色文字放底部（无边框），标签用带边框徽章，分两行展示 |
| #20 | 用户前端移动端无导航菜单 | 🔴 高 | `NavTabs` 添加 `sm:` 响应式尺寸（移动端缩小按钮和文字） |
| #21 | 管理后台移动端无法左右滚动 | 🔴 高 | `root.tsx` 内容容器添加 `overflow-x-auto` |

---

## 重要注意事项

### ⚠️ 后端开发

1. **探测任务 ID 必须隔离**：MonitorSentinel 和 ServiceSentinel 使用不同的 TaskType 空间，MonitorSentinel 所有任务 ID 需加 `10000000` 偏移量
2. **结果路由顺序不可变更**：`monitorsentinel.HandleResult` 必须在 `servicesentinel.Dispatch` 之前调用，否则监控结果会被服务哨兵错误消费
3. **MonitorHistory 自动清理**：`CleanMonitorHistory()` 需在 `singleton.go` 初始化时注册，确保 30 天旧数据定期删除
4. **通知占位符扩展**：新增监控相关占位符需同步修改 `NotificationServerBundle` 结构体和 `SendMonitorNotification` 方法
5. **分组类型使用 category1 字段**：不要使用 category2，TCP 和 Web 的分组类型都存储在 `category1`（JSON 字符串中读写的字段）
6. **标签持久化**：CRUD 操作中必须显式赋值 `m.Tags = mf.Tags`，GORM JSON 字段不会自动映射
7. **DataPoint JSON 字段名**：前端使用 `ts`/`delay`/`status`（小写），后端 JSON tag 需完全一致
8. **config.yaml 模板名**：`user_template` 需与 `cmd/dashboard/user-dist` 目录名对应
9. **路由白名单**：用户前端新增页面需在 `controller.go` 的 `frontendPageUrlRegistry` 中注册

### ⚠️ 管理前端

1. **分组编辑弹窗**：Web 和 TCP 分组共用 `server-group.tsx` 组件，通过 `category1` 和标题国际化区分
2. **表单验证**：使用 `zodResolver` 时注意 `tsc -b` 模式下可能有类型推断问题，必要时使用 `as any` 绕过
3. **分组列拆分**：Web 列表按 `category1=business/function` 拆分两列；TCP 按 `region/device_type` 拆分。颜色标识：区域=蓝色、设备类型=紫色、业务=琥珀色、功能=翡翠色
4. **移动端适配**：`root.tsx` 内容区需 `overflow-x-auto`；NavTabs 需 `sm:` 响应式断点

### ⚠️ 用户前端

1. **category1 vs category2**：分组数据从 `category1` 字段读取，不是 `category2`
2. **卡片布局规范**：分组名放底部用纯色文字（无边框），标签放分组名下方用带边框徽章（`badge` 样式），分成两行
3. **移动端菜单**：NavTabs 组件需有 `sm:px-4 sm:py-2 sm:text-sm` 等响应式类，确保移动端可见

---

## 技术栈

| 层 | 技术 |
|----|------|
| 后端 | Go + Gin + GORM + SQLite + gRPC |
| 管理前端 | React 18 + TypeScript + shadcn/ui + SWR + react-hook-form + zod + TanStack Table + Vite |
| 用户前端 | React 18 + TypeScript + TanStack Query + react-router-dom v6 + i18next + Vite |
| E2E 测试 | Playwright (管理前端) |

---

## 快速开始

### 后端构建

```bash
cd nezha
go build -o nezha-dashboard ./cmd/dashboard
```

### 管理前端构建

```bash
cd admin-frontend
npm install
npm run build
```

### 用户前端构建

```bash
cd user-frontend
npm install
npm run build
```

### 一键构建（Windows PowerShell）

```powershell
cd nezha
.\run.ps1
```

---

## 上游项目

- 后端：[nezhahq/nezha](https://github.com/nezhahq/nezha)
- 管理前端：[nezhahq/admin-frontend](https://github.com/nezhahq/admin-frontend)
- 用户前端：[hamster1963/nezha-dash](https://github.com/hamster1963/nezha-dash)
