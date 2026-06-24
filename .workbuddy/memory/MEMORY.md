# 哪吒监控二次开发 — 项目记忆

## 项目概述
基于 Nezha（哪吒监控）的二次开发，新增 Web 服务监控和 TCP 设备监控功能。

## 技术栈
- 后端: Go + Gin + GORM + SQLite
- 管理前端: React + shadcn/ui + SWR + react-hook-form + zod + TanStack Table
- 用户前端: React + TanStack Query + react-router-dom v6 + i18next

## 新增后端文件
- `model/monitor.go` — WebMonitor, TCPMonitor, MonitorHistory 模型 + GORM Hooks
- `cmd/dashboard/controller/monitor.go` — CRUD 控制器 + 历史查询
- `service/singleton/monitorsentinel.go` — 探测调度引擎、结果处理、告警

## 修改的后端文件
- `model/api_token.go` — 新增 6 个监控 scope + 2 个通配符（web-monitor, tcp-monitor）
- `model/service_history_api.go` — 共用 DataPoint 结构体（json: ts/delay/status）
- `service/singleton/singleton.go` — MonitorShared 初始化 + AutoMigrate + 历史清理
- `service/rpc/nezha.go` — 结果路由：MonitorSentinel 先于 ServiceSentinel 处理
- `cmd/dashboard/controller/controller.go` — API 路由 + 前端 URL 注册

## 新增前端文件
- `api/monitor.ts` — 完整 API 客户端（Web/TCP Monitor + History 类型）
- `routes/web-monitor.tsx` — Web 监控列表页（TanStack Table）
- `routes/tcp-monitor.tsx` — TCP 监控列表页
- `components/web-monitor.tsx` — Web 监控创建/编辑表单 Dialog（含通知组/触发任务）
- `components/tcp-monitor.tsx` — TCP 监控创建/编辑表单 Dialog（含通知组/触发任务）
- `components/monitor-history.tsx` — 历史数据查看 Dialog（含 SVG 延迟趋势图）

## 关键设计决策
1. **Task ID 隔离**: MonitorSentinel 使用 `ID + 10000000` 偏移量避免与 ServiceSentinel ID 冲突
2. **结果路由**: `service/rpc/nezha.go` 中 MonitorSentinel.HandleResult 在 ServiceSentinel.Dispatch 之前调用
3. **分组体系**: TCP/Web 监控直接使用原有 server group（`group_ids` 字段），不另建 monitor_group 表
4. **覆盖范围**: CoverAll(0) = 探测全部服务器排除指定, CoverIgnoreAll(1) = 仅探测指定
5. **DataPoint 共用**: 复用 `model.DataPoint`（ts/delay/status）不创建新的 DataPoint 类型
6. **通知组**: 默认值 0 = 不发送通知，前端用 Select 组件选择通知组
7. **用户前端**: GET 端点已移至 optionalAuth 路由组，登录用户可见监控状态
8. **历史清理**: MonitorHistory 保留 30 天，在 CleanMonitorHistory() 中定期清理
9. **Agent 数据格式约束**: nezha-agent 的 `TaskTypeHTTPGet` (type=1) 只接受纯 URL 字符串作为 Task.Data，不支持 JSON 格式。因此 Web 监控的 POST/自定义 Header/Body/Timeout 功能暂不可用，需 agent 端配合改造。`sendWebProbe` 直接发送 `wm.URL` 作为 Data。
10. **TCP 监控 Port 约束**: TCP 探测需要 `Port > 0` 才会发出，前端表单 port 默认 `undefined` 并校验 `min(1)` 强制输入。
11. **双模探测**: 系统设置 `MonitorProbeMode` 控制探测方式。`"active"`（默认）→ Dashboard 直接从服务器发起 HTTP/TCP/ICMP 探测，不依赖 Agent。`"agent"` → 通过 gRPC 下发给 nezha-agent 执行（兼容旧行为）。active 模式下 ICMP 需要 root/Admin 权限。active 模式不需要配置 servers（直接探测 URL/host 目标），agent 模式完全保持原有行为。
12. **分组类型体系**: TCP/Web 分组通过 `category1` 字段存储分组类型（不再使用 category2）。TCP: `"region"`(区域) / `"device_type"`(设备类型)；Web: `"business"`(业务) / `"function"`(功能)。分组列表展示中文标签。监控列表按分组类型拆分双下拉筛选（AND 逻辑）。
13. **双分组过滤**: `listWebMonitor`/`listTCPMonitor` 支持 `group_id` + `group_id2` 两个查询参数（AND 逻辑，LIKE 匹配 JSON 数组字符串）。