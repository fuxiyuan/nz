# 哪吒监控 · 二次开发版 — 后端

> 基于 [nezhahq/nezha](https://github.com/nezhahq/nezha) 的二次开发后端。

## 二次开发新增/修改

### 新增文件

| 文件 | 说明 |
|------|------|
| `model/monitor.go` | WebMonitor、TCPMonitor、MonitorHistory 数据模型（GORM + Hooks） |
| `cmd/dashboard/controller/monitor.go` | 监控 CRUD 控制器 + 历史查询 API |
| `service/singleton/monitorsentinel.go` | 探测调度引擎、结果处理、告警发送 |

### 修改文件

| 文件 | 修改内容 |
|------|----------|
| `model/api_token.go` | 新增 6 个监控 scope + 2 个通配符（web-monitor、tcp-monitor） |
| `model/notification.go` | NotificationServerBundle 新增监控分组/标签字段 + 占位符扩展 |
| `model/service_history_api.go` | DataPoint 共用（JSON: ts/delay/status） |
| `service/singleton/singleton.go` | MonitorShared 初始化 + AutoMigrate + MonitorHistory 30天清理 |
| `service/singleton/notification.go` | getGroupTypes() + SendMonitorNotification 监控字段填充 |
| `service/rpc/nezha.go` | MonitorSentinel 在 ServiceSentinel 之前处理结果 |
| `cmd/dashboard/controller/controller.go` | API 路由 + 前端 URL 白名单 |
| `data/config.yaml` | user_template 修正为 user-dist |

---

## ⚠️ 关键约束与注意事项

### 1. 探测任务 ID 隔离
MonitorSentinel 所有探测任务使用 `ID + 10000000` 偏移量，避免与 ServiceSentinel 的 TaskType 空间冲突。**不可移除偏移量**，否则会导致任务被错误路由。

### 2. 结果路由顺序
`service/rpc/nezha.go` 中 `MonitorSentinel.HandleResult()` 必须在 `ServiceSentinel.Dispatch()` 之前调用。颠倒顺序会导致监控结果被服务哨兵错误消费。

### 3. 双模探测
- `MonitorProbeMode = "active"`（默认）：Dashboard 直接发起 HTTP/TCP/ICMP 探测，不依赖 Agent。ICMP 需要 root/Admin 权限。
- `MonitorProbeMode = "agent"`：通过 gRPC 下发 nezha-agent 执行，兼容旧行为。

### 4. Agent 数据格式约束
nezha-agent 的 `TaskTypeHTTPGet`（type=1）只接受纯 URL 字符串作为 Task.Data，不支持 JSON 格式。Web 监控的 POST/自定义 Header/Body/Timeout 功能需要 agent 端改造后才可用。

### 5. TCP 探测条件
TCP 探测需要 `Port > 0` 才会发出探测请求。

### 6. 标签持久化
CRUD 操作中必须显式赋值 `m.Tags = mf.Tags`，GORM 的 JSON 字段不会通过 `Bind` 自动映射。

### 7. DataPoint JSON 字段
前端使用的字段名为 `ts`、`delay`、`status`（小写），后端 JSON tag 必须完全一致。

### 8. 分组类型
TCP 和 Web 监控的分组类型通过 Server Group 的 `category1` 字段存储：
- TCP: `"region"`（区域）/ `"device_type"`（设备类型）
- Web: `"business"`（业务）/ `"function"`（功能）

### 9. 路由白名单
用户前端新页面需在 `cmd/dashboard/controller/controller.go` 的 `frontendPageUrlRegistry` 中注册。

### 10. 配置文件模板名
`data/config.yaml` 中 `user_template` 必须与实际 `cmd/dashboard/user-dist` 目录名一致。

---

## 上游文档

详见 [nezhahq/nezha](https://github.com/nezhahq/nezha)
