package singleton

import (
	"fmt"
	"log"
	"sync"
	"time"

	"github.com/jinzhu/copier"

	"github.com/nezhahq/nezha/model"
)

const (
	_RuleCheckNoData = iota
	_RuleCheckFail
	_RuleCheckPass
)

type NotificationHistory struct {
	Duration time.Duration
	Until    time.Time
}

// 报警规则
var (
	AlertsLock                    sync.RWMutex
	Alerts                        []*model.AlertRule
	alertsStore                   map[uint64]map[uint64][][]bool       // [alert_id][server_id] -> [timeTick][ruleId] 时间点对应的rule的检查结果
	alertsPrevState               map[uint64]map[uint64]uint8          // [alert_id][server_id] -> 对应报警规则的上一次报警状态
	AlertsCycleTransferStatsStore map[uint64]*model.CycleTransferStats // [alert_id] -> 对应报警规则的周期流量统计
)

// addCycleTransferStatsInfo 向AlertsCycleTransferStatsStore中添加周期流量报警统计信息
func addCycleTransferStatsInfo(alert *model.AlertRule) {
	if !alert.Enabled() {
		return
	}
	for _, rule := range alert.Rules {
		if !rule.IsTransferDurationRule() {
			continue
		}
		if AlertsCycleTransferStatsStore[alert.ID] == nil {
			from := rule.GetTransferDurationStart()
			to := rule.GetTransferDurationEnd()
			AlertsCycleTransferStatsStore[alert.ID] = &model.CycleTransferStats{
				Name:       alert.Name,
				From:       from,
				To:         to,
				Max:        uint64(rule.Max),
				Min:        uint64(rule.Min),
				ServerName: make(map[uint64]string),
				Transfer:   make(map[uint64]uint64),
				NextUpdate: make(map[uint64]time.Time),
			}
		}
	}
}

// AlertSentinelStart 报警器启动
func AlertSentinelStart() {
	alertsStore = make(map[uint64]map[uint64][][]bool)
	alertsPrevState = make(map[uint64]map[uint64]uint8)
	AlertsCycleTransferStatsStore = make(map[uint64]*model.CycleTransferStats)
	AlertsLock.Lock()
	if err := DB.Find(&Alerts).Error; err != nil {
		panic(err)
	}
	for _, alert := range Alerts {
		alertsStore[alert.ID] = make(map[uint64][][]bool)
		alertsPrevState[alert.ID] = make(map[uint64]uint8)
		addCycleTransferStatsInfo(alert)
	}
	AlertsLock.Unlock()

	time.Sleep(time.Second * 10)
	lastPrint := time.Now()
	var checkCount uint64
	ticker := time.Tick(3 * time.Second) // 3秒钟检查一次
	for startedAt := range ticker {
		checkStatus()
		checkCount++
		if lastPrint.Before(startedAt.Add(-1 * time.Hour)) {
			if Conf.Debug {
				log.Printf("NEZHA>> Checking alert rules %d times each hour %v %v", checkCount, startedAt, time.Now())
			}
			checkCount = 0
			lastPrint = startedAt
		}
	}
}

func OnRefreshOrAddAlert(alert *model.AlertRule) {
	AlertsLock.Lock()
	defer AlertsLock.Unlock()
	delete(alertsStore, alert.ID)
	delete(alertsPrevState, alert.ID)
	var isEdit bool
	for i := range Alerts {
		if Alerts[i].ID == alert.ID {
			Alerts[i] = alert
			isEdit = true
		}
	}
	if !isEdit {
		Alerts = append(Alerts, alert)
	}
	alertsStore[alert.ID] = make(map[uint64][][]bool)
	alertsPrevState[alert.ID] = make(map[uint64]uint8)
	delete(AlertsCycleTransferStatsStore, alert.ID)
	addCycleTransferStatsInfo(alert)
}

func OnDeleteAlert(id []uint64) {
	AlertsLock.Lock()
	defer AlertsLock.Unlock()
	for _, i := range id {
		delete(alertsStore, i)
		delete(alertsPrevState, i)
		currentAlerts := Alerts[:0]
		for _, alert := range Alerts {
			if alert.ID != i {
				currentAlerts = append(currentAlerts, alert)
			}
		}
		Alerts = currentAlerts
		delete(AlertsCycleTransferStatsStore, i)
	}
}

// checkStatus 检查报警规则并发送报警
func checkStatus() {
	AlertsLock.RLock()
	defer AlertsLock.RUnlock()
	m := ServerShared.GetList()

	// 记录本轮已发送监控通知的 alert ID，避免重复发送
	monitorIncidentSent := make(map[uint64]bool)
	monitorResolvedSent := make(map[uint64]bool)

	for _, alert := range Alerts {
		// 跳过未启用
		if !alert.Enabled() {
			continue
		}
		hasMonitor := model.HasMonitorRules(alert.Rules)
		muteBase := time.Duration(alert.NotificationMuteBaseMinutes) * time.Minute

		// 监控类规则（TCP/Web）需要遍历 server 来匹配 MonitorHistory.server_id。
		// agent 模式下每个 agent server 独立上报；active 模式下 server_id=0。
		// 当没有任何注册 server 时（纯 active 模式），使用虚拟 server ID=0 确保循环至少执行一次。
		servers := m
		if hasMonitor && len(servers) == 0 {
			servers = map[uint64]*model.Server{0: {Common: model.Common{ID: 0}}}
		}

		for _, server := range servers {
			// 监测点
			UserLock.RLock()
			var role model.Role
			if u, ok := UserInfoMap[alert.UserID]; !ok {
				role = model.RoleMember
			} else {
				role = u.Role
			}
			UserLock.RUnlock()
			if alert.UserID != server.GetUserID() && !role.IsAdmin() {
				continue
			}
			alertsStore[alert.ID][server.ID] = append(alertsStore[alert.
				ID][server.ID], alert.Snapshot(AlertsCycleTransferStatsStore[alert.ID], server, DB))
			// 发送通知，分为触发报警和恢复通知
			_, passed := alert.Check(alertsStore[alert.ID][server.ID])
			// 保存当前服务器状态信息
			curServer := model.Server{}
			copier.Copy(&curServer, server)

			// 本次未通过检查
			if !passed {
				// 始终触发模式或上次检查不为失败时触发报警（跳过单次触发+上次失败的情况）
				if alert.TriggerMode == model.ModeAlwaysTrigger || alertsPrevState[alert.ID][server.ID] != _RuleCheckFail {
					alertsPrevState[alert.ID][server.ID] = _RuleCheckFail

					// 监控类规则：每轮只发一次（不区分 server）
					if hasMonitor && !monitorIncidentSent[alert.ID] {
						monitorIncidentSent[alert.ID] = true
						go sendMonitorIncidentNotifications(alert, &curServer)
					} else if !hasMonitor {
						message := fmt.Sprintf("[%s] %s(%s) %s", Localizer.T("Incident"),
							server.Name, IPDesensitize(server.GeoIP.IP.Join()), alert.Name)
						go CronShared.SendTriggerTasks(alert.FailTriggerTasks, curServer.ID, alert.UserID)
						go NotificationShared.SendNotification(alert.NotificationGroupID, message, NotificationMuteLabel.ServerIncident(server.ID, alert.ID), muteBase, &curServer)
						// 清除恢复通知的静音缓存
						NotificationShared.UnMuteNotification(alert.NotificationGroupID, NotificationMuteLabel.ServerIncidentResolved(server.ID, alert.ID))
					}
				}
			} else {
				// 本次通过检查但上一次的状态为失败，则发送恢复通知
				if alertsPrevState[alert.ID][server.ID] == _RuleCheckFail {
					// 监控类规则：每轮只发一次
					if hasMonitor && !monitorResolvedSent[alert.ID] {
						monitorResolvedSent[alert.ID] = true
						go sendMonitorResolvedNotifications(alert, &curServer)
					} else if !hasMonitor {
						message := fmt.Sprintf("[%s] %s(%s) %s", Localizer.T("Resolved"),
							server.Name, IPDesensitize(server.GeoIP.IP.Join()), alert.Name)
						go CronShared.SendTriggerTasks(alert.RecoverTriggerTasks, curServer.ID, alert.UserID)
						go NotificationShared.SendNotification(alert.NotificationGroupID, message, NotificationMuteLabel.ServerIncidentResolved(server.ID, alert.ID), muteBase, &curServer)
						// 清除失败通知的静音缓存
						NotificationShared.UnMuteNotification(alert.NotificationGroupID, NotificationMuteLabel.ServerIncident(server.ID, alert.ID))
					}
				}
				alertsPrevState[alert.ID][server.ID] = _RuleCheckPass
			}
			// 清理旧数据：保留窗口由规则定义决定（各规则 Duration 的最大值），
			// 而非 Check 的判定结果。window==0 表示没有任何有效规则需要回看历史
			// （例如全部 Duration<=0），此时清空采样避免切片无限增长。
			window := alert.RetentionWindow()
			samples := alertsStore[alert.ID][server.ID]
			if window <= 0 {
				alertsStore[alert.ID][server.ID] = samples[:0]
			} else if window < len(samples) {
				alertsStore[alert.ID][server.ID] = samples[len(samples)-window:]
			}
		}
	}
}

// queryMonitorHistoryForNotify 查询 MonitorHistory 用于通知发送，兼容 agent 和 active 模式
func queryMonitorHistoryForNotify(serverID uint64, dbType string) []model.MonitorHistory {
	var h []model.MonitorHistory
	DB.Where("server_id = ? AND monitor_type = ? AND created_at > ?",
		serverID, dbType, time.Now().Add(-10*time.Minute)).
		Order("created_at DESC").
		Find(&h)
	if len(h) == 0 && serverID != 0 {
		DB.Where("server_id = 0 AND monitor_type = ? AND created_at > ?",
			dbType, time.Now().Add(-10*time.Minute)).
			Order("created_at DESC").
			Find(&h)
	}
	return h
}

// querySingleMonitorHistoryForNotify 查询单条 MonitorHistory 用于通知发送
func querySingleMonitorHistoryForNotify(monitorID, serverID uint64, dbType string) *model.MonitorHistory {
	var mh model.MonitorHistory
	err := DB.Where("monitor_id = ? AND server_id = ? AND monitor_type = ?",
		monitorID, serverID, dbType).
		Order("created_at DESC").First(&mh).Error
	if err != nil && serverID != 0 {
		err = DB.Where("monitor_id = ? AND server_id = 0 AND monitor_type = ?",
			monitorID, dbType).
			Order("created_at DESC").First(&mh).Error
	}
	if err != nil {
		return nil
	}
	return &mh
}

// sendMonitorIncidentNotifications 为监控类报警规则发送带 monitor 占位符的故障通知
func sendMonitorIncidentNotifications(alert *model.AlertRule, server *model.Server) {
	for _, rule := range alert.Rules {
		if rule == nil || !rule.IsMonitorRule() {
			continue
		}
		dbType := "tcp"
		if rule.Type == "web_monitor" {
			dbType = "web"
		}

		if rule.Cover == model.RuleCoverAll {
			histories := queryMonitorHistoryForNotify(server.ID, dbType)

			latest := make(map[uint64]model.MonitorHistory)
			for _, h := range histories {
				if _, ok := latest[h.MonitorID]; !ok {
					latest[h.MonitorID] = h
				}
			}

			for monitorID, mh := range latest {
				if rule.Ignore[monitorID] {
					continue
				}
				notifyMonitorResult(alert, server, mh.MonitorID, dbType, mh.Success, mh.Latency)
			}
		} else {
			for monitorID, selected := range rule.Ignore {
				if !selected {
					continue
				}
				mh := querySingleMonitorHistoryForNotify(monitorID, server.ID, dbType)
				if mh == nil {
					continue
				}
				notifyMonitorResult(alert, server, monitorID, dbType, mh.Success, mh.Latency)
			}
		}
	}
}

// sendMonitorResolvedNotifications 为监控类报警规则发送恢复通知
func sendMonitorResolvedNotifications(alert *model.AlertRule, server *model.Server) {
	for _, rule := range alert.Rules {
		if rule == nil || !rule.IsMonitorRule() {
			continue
		}
		dbType := "tcp"
		if rule.Type == "web_monitor" {
			dbType = "web"
		}

		if rule.Cover == model.RuleCoverAll {
			histories := queryMonitorHistoryForNotify(server.ID, dbType)

			latest := make(map[uint64]model.MonitorHistory)
			for _, h := range histories {
				if _, ok := latest[h.MonitorID]; !ok {
					latest[h.MonitorID] = h
				}
			}

			for monitorID, mh := range latest {
				if rule.Ignore[monitorID] {
					continue
				}
				notifyMonitorResult(alert, server, mh.MonitorID, dbType, mh.Success, mh.Latency)
			}
		} else {
			for monitorID, selected := range rule.Ignore {
				if !selected {
					continue
				}
				mh := querySingleMonitorHistoryForNotify(monitorID, server.ID, dbType)
				if mh == nil {
					continue
				}
				notifyMonitorResult(alert, server, monitorID, dbType, mh.Success, mh.Latency)
			}
		}
	}
}

// notifyMonitorResult 根据 MonitorHistory 结果发送单条 Web/TCP 监控通知
func notifyMonitorResult(alert *model.AlertRule, server *model.Server, monitorID uint64, dbType string, success bool, latency float64) {
	var webMonitor *model.WebMonitor
	var tcpMonitor *model.TCPMonitor
	status := "DOWN"
	if success {
		status = "UP"
	}
	muteBase := time.Duration(alert.NotificationMuteBaseMinutes) * time.Minute

	if dbType == "web" {
		var wm model.WebMonitor
		if err := DB.First(&wm, monitorID).Error; err != nil {
			return
		}
		webMonitor = &wm
		NotificationShared.SendMonitorNotification(
			alert.NotificationGroupID,
			fmt.Sprintf("[%s] %s", Localizer.T("Incident"), alert.Name),
			NotificationMuteLabel.MonitorIncident(monitorID, "web"),
			muteBase,
			server, webMonitor, nil, status, latency,
		)
	} else {
		var tm model.TCPMonitor
		if err := DB.First(&tm, monitorID).Error; err != nil {
			return
		}
		tcpMonitor = &tm
		NotificationShared.SendMonitorNotification(
			alert.NotificationGroupID,
			fmt.Sprintf("[%s] %s", Localizer.T("Incident"), alert.Name),
			NotificationMuteLabel.MonitorIncident(monitorID, "tcp"),
			muteBase,
			server, nil, tcpMonitor, status, latency,
		)
	}
}
