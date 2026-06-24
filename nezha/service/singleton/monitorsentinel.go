package singleton

import (
	"log"
	"net"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/nezhahq/nezha/model"
	pb "github.com/nezhahq/nezha/proto"
	"golang.org/x/net/icmp"
	"golang.org/x/net/ipv4"
)

// MonitorSentinel 管理Web/TCP监控探测的调度和执行
type MonitorSentinel struct {
	webMonitors map[uint64]*model.WebMonitor
	tcpMonitors map[uint64]*model.TCPMonitor
	mu          sync.RWMutex

	// 并发控制
	concurrencySem chan struct{}

	// 上一次探测失败的记录，用于判断是否需要告警（防抖）
	lastFailAlert map[uint64]map[uint64]time.Time // [monitorID][serverID] -> last alert time
	failAlertMu   sync.Mutex

	// 实时探测结果缓存：[monitorID][serverID] -> last probe result
	probeResults map[uint64]map[uint64]*ProbeResult
	probeMu      sync.RWMutex
}

// ProbeResult 单次探测结果
type ProbeResult struct {
	Success  bool      `json:"success"`
	Latency  float64   `json:"latency"`  // 延迟(ms)
	Time     time.Time `json:"time"`     // 探测时间
}

// monitorTaskIDOffset 为MonitorSentinel的任务ID添加偏移量，
// 防止与ServiceSentinel的任务ID冲突（两者都使用数据库自增主键，
// 从1开始，可能导致ID碰撞）
const monitorTaskIDOffset uint64 = 10000000

// NewMonitorSentinel 创建新的监控哨兵
func NewMonitorSentinel(maxConcurrency int) *MonitorSentinel {
	ms := &MonitorSentinel{
		webMonitors:    make(map[uint64]*model.WebMonitor, 0),
		tcpMonitors:    make(map[uint64]*model.TCPMonitor, 0),
		concurrencySem: make(chan struct{}, maxConcurrency),
		lastFailAlert:  make(map[uint64]map[uint64]time.Time, 0),
		probeResults:   make(map[uint64]map[uint64]*ProbeResult, 0),
	}

	// 从数据库加载数据
	ms.reloadAll()

	// 启动调度循环
	go ms.schedulerLoop()

	return ms
}

func (ms *MonitorSentinel) reloadAll() {
	var wms []*model.WebMonitor
	if err := DB.Find(&wms).Error; err != nil {
		log.Printf("NEZHA>> MonitorSentinel reload web monitors error: %v", err)
	}
	var tms []*model.TCPMonitor
	if err := DB.Find(&tms).Error; err != nil {
		log.Printf("NEZHA>> MonitorSentinel reload tcp monitors error: %v", err)
	}

	ms.mu.Lock()
	defer ms.mu.Unlock()

	ms.webMonitors = make(map[uint64]*model.WebMonitor, len(wms))
	for _, wm := range wms {
		ms.webMonitors[wm.ID] = wm
	}

	ms.tcpMonitors = make(map[uint64]*model.TCPMonitor, len(tms))
	for _, tm := range tms {
		ms.tcpMonitors[tm.ID] = tm
	}
}

// UpdateWebMonitor 更新或添加Web监控任务
func (ms *MonitorSentinel) UpdateWebMonitor(wm *model.WebMonitor) {
	ms.mu.Lock()
	ms.webMonitors[wm.ID] = wm
	ms.mu.Unlock()
}

// UpdateTCPMonitor 更新或添加TCP监控任务
func (ms *MonitorSentinel) UpdateTCPMonitor(tm *model.TCPMonitor) {
	ms.mu.Lock()
	ms.tcpMonitors[tm.ID] = tm
	ms.mu.Unlock()
}

// DeleteWebMonitors 删除Web监控任务
func (ms *MonitorSentinel) DeleteWebMonitors(ids []uint64) {
	ms.mu.Lock()
	defer ms.mu.Unlock()
	for _, id := range ids {
		delete(ms.webMonitors, id)
	}
}

// DeleteTCPMonitors 删除TCP监控任务
func (ms *MonitorSentinel) DeleteTCPMonitors(ids []uint64) {
	ms.mu.Lock()
	defer ms.mu.Unlock()
	for _, id := range ids {
		delete(ms.tcpMonitors, id)
	}
}

// HandleResult 处理Agent返回的探测结果
// 返回 true 表示结果被处理（属于监控探测），false 表示不属于
func (ms *MonitorSentinel) HandleResult(taskID uint64, taskType uint64, result *pb.TaskResult, reporter uint64) bool {
	// 减去偏移量恢复原始监控ID
	origID := taskID
	if taskID >= monitorTaskIDOffset {
		origID = taskID - monitorTaskIDOffset
	}

	ms.mu.RLock()
	_, webExists := ms.webMonitors[origID]
	_, tcpExists := ms.tcpMonitors[origID]
	ms.mu.RUnlock()

	if !webExists && !tcpExists {
		return false
	}

	var monitorType string
	if webExists {
		monitorType = "web"
	} else {
		monitorType = "tcp"
	}

	// 存储实时探测结果（用于列表展示）
	ms.storeProbeResult(origID, reporter, result.GetSuccessful(), float64(result.GetDelay()))

	// 调试日志：记录每次收到的探测结果
	log.Printf("NEZHA>> MonitorSentinel result: type=%s id=%d server=%d success=%v latency=%.2fms",
		monitorType, origID, reporter, result.GetSuccessful(), float64(result.GetDelay()))

	// 存储历史记录
	history := model.MonitorHistory{
		MonitorID:   origID,
		MonitorType: monitorType,
		ServerID:    reporter,
		Success:     result.GetSuccessful(),
		Latency:     float64(result.GetDelay()),
		CreatedAt:   time.Now(),
	}

	if !result.GetSuccessful() {
		history.ErrorMessage = result.GetData()
	}

	if err := DB.Create(&history).Error; err != nil {
		log.Printf("NEZHA>> MonitorSentinel store history error: %v", err)
	}

	// 探测失败时触发告警（跳过已下线的TCP监控）
	if !result.GetSuccessful() {
		if monitorType == "tcp" {
			ms.mu.RLock()
			if tm, ok := ms.tcpMonitors[origID]; ok && tm.Decommissioned {
				ms.mu.RUnlock()
				return true
			}
			ms.mu.RUnlock()
		}
		ms.triggerFailureAlert(origID, monitorType, reporter, result.GetData())
	}

	return true
}

// storeProbeResult 存储实时探测结果
func (ms *MonitorSentinel) storeProbeResult(monitorID uint64, serverID uint64, success bool, latency float64) {
	ms.probeMu.Lock()
	defer ms.probeMu.Unlock()

	if ms.probeResults[monitorID] == nil {
		ms.probeResults[monitorID] = make(map[uint64]*ProbeResult)
	}
	ms.probeResults[monitorID][serverID] = &ProbeResult{
		Success: success,
		Latency: latency,
		Time:    time.Now(),
	}
}

// GetWebMonitorStatus 获取Web监控实时状态（用于列表展示）
// 返回：status (online/offline), latency (最新延迟ms), lastCheckedAt (最后探测时间)
func (ms *MonitorSentinel) GetWebMonitorStatus(monitorID uint64) (string, float64, *time.Time) {
	ms.probeMu.RLock()
	defer ms.probeMu.RUnlock()

	results, ok := ms.probeResults[monitorID]
	if !ok || len(results) == 0 {
		return "offline", 0, nil
	}

	var latestResult *ProbeResult
	var latestTime time.Time
	var totalLatency float64
	var successCount int

	for _, r := range results {
		if r.Time.After(latestTime) {
			latestTime = r.Time
			latestResult = r
		}
		totalLatency += r.Latency
		if r.Success {
			successCount++
		}
	}

	// 有任何一次成功即为在线
	status := "offline"
	if successCount > 0 {
		status = "online"
	}

	latency := 0.0
	if latestResult != nil {
		latency = latestResult.Latency
	}

	var lastChecked *time.Time
	if latestResult != nil {
		t := latestResult.Time
		lastChecked = &t
	}

	return status, latency, lastChecked
}

// GetTCPMonitorStatus 获取TCP监控实时状态（用于列表展示）
// 始终基于探测结果判定 online/offline，decommissioned 是独立的标志位
// 即使已下线，探测仍在继续，状态仍反映真实探测结果
// 返回：status (online/offline), latency (最新延迟ms), decommissioned, lastCheckedAt
func (ms *MonitorSentinel) GetTCPMonitorStatus(monitorID uint64) (string, float64, bool, *time.Time) {
	ms.probeMu.RLock()
	defer ms.probeMu.RUnlock()

	ms.mu.RLock()
	tm, exists := ms.tcpMonitors[monitorID]
	decommissioned := exists && tm.Decommissioned
	ms.mu.RUnlock()

	results, ok := ms.probeResults[monitorID]
	if !ok || len(results) == 0 {
		return "offline", 0, decommissioned, nil
	}

	var latestResult *ProbeResult
	var latestTime time.Time
	var successCount int

	for _, r := range results {
		if r.Time.After(latestTime) {
			latestTime = r.Time
			latestResult = r
		}
		if r.Success {
			successCount++
		}
	}

	status := "offline"
	if successCount > 0 {
		status = "online"
	}

	latency := 0.0
	if latestResult != nil {
		latency = latestResult.Latency
	}

	var lastChecked *time.Time
	if latestResult != nil {
		t := latestResult.Time
		lastChecked = &t
	}

	return status, latency, decommissioned, lastChecked
}

// UpdateTCPMonitorDecommissioned 更新TCP监控的下线状态
func (ms *MonitorSentinel) UpdateTCPMonitorDecommissioned(id uint64, decommissioned bool) {
	ms.mu.Lock()
	defer ms.mu.Unlock()

	if tm, ok := ms.tcpMonitors[id]; ok {
		tm.Decommissioned = decommissioned
	}
}

// ResetTCPMonitorProbeResults 重置TCP监控的探测结果（上线后重新探测）
func (ms *MonitorSentinel) ResetTCPMonitorProbeResults(id uint64) {
	ms.probeMu.Lock()
	defer ms.probeMu.Unlock()
	delete(ms.probeResults, id)
}

// triggerFailureAlert 触发失败告警通知
func (ms *MonitorSentinel) triggerFailureAlert(monitorID uint64, monitorType string, serverID uint64, errMsg string) {
	ms.failAlertMu.Lock()
	defer ms.failAlertMu.Unlock()

	// 获取服务器名称
	serverMap := ServerShared.GetList()
	server, ok := serverMap[serverID]
	if !ok {
		return
	}

	// 获取监控任务信息
	var monitorName string
	var notificationGroupID uint64

	ms.mu.RLock()
	if monitorType == "web" {
		if wm, ok := ms.webMonitors[monitorID]; ok {
			monitorName = wm.Name
			notificationGroupID = wm.NotificationGroupID
		}
	} else {
		if tm, ok := ms.tcpMonitors[monitorID]; ok {
			monitorName = tm.Name
			notificationGroupID = tm.NotificationGroupID
		}
	}
	ms.mu.RUnlock()

	if notificationGroupID == 0 {
		return
	}

	// 防抖：5分钟内同一任务+服务器只告警一次
	if ms.lastFailAlert[monitorID] == nil {
		ms.lastFailAlert[monitorID] = make(map[uint64]time.Time)
	}
	lastAlert, alerted := ms.lastFailAlert[monitorID][serverID]
	if alerted && time.Since(lastAlert) < 5*time.Minute {
		return
	}

	ms.lastFailAlert[monitorID][serverID] = time.Now()

	// 发送告警通知
	msg := Localizer.Tf("[%s %s] %s: %s %s", Localizer.T("Monitor"), monitorName, Localizer.T("probe failed"), server.Name, errMsg)

	// 复制服务器信息用于通知
	var curServer model.Server
	curServer.ID = server.ID
	curServer.Name = server.Name
	curServer.DisplayIndex = server.DisplayIndex
	curServer.Common.UserID = server.GetUserID()

	// 构建监控上下文用于模板变量
	var webMonitor *model.WebMonitor
	var tcpMonitor *model.TCPMonitor
	ms.mu.RLock()
	if monitorType == "web" {
		if wm, ok := ms.webMonitors[monitorID]; ok {
			copiedWM := *wm
			webMonitor = &copiedWM
		}
	} else {
		if tm, ok := ms.tcpMonitors[monitorID]; ok {
			copiedTM := *tm
			tcpMonitor = &copiedTM
		}
	}
	ms.mu.RUnlock()

	NotificationShared.SendMonitorNotification(
		notificationGroupID,
		msg,
		"",
		0,
		&curServer,
		webMonitor,
		tcpMonitor,
		"DOWN",
		0,
	)
}

// schedulerLoop 调度循环，定期发送探测任务
func (ms *MonitorSentinel) schedulerLoop() {
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()

	lastProbe := make(map[string]time.Time) // key: "monitorType:monitorID:serverID"

	for range ticker.C {
		ms.scheduleProbes(lastProbe)
	}
}

// scheduleProbes 发送探测任务
// active 模式：Dashboard 直接发起 HTTP/TCP/ICMP 探测，不依赖 Agent
// agent 模式：通过 gRPC 下发给 Agent 执行（兼容旧行为）
func (ms *MonitorSentinel) scheduleProbes(lastProbe map[string]time.Time) {
	ms.mu.RLock()
	webMonitors := make([]*model.WebMonitor, 0, len(ms.webMonitors))
	for _, wm := range ms.webMonitors {
		if wm.Enabled {
			webMonitors = append(webMonitors, wm)
		}
	}
	tcpMonitors := make([]*model.TCPMonitor, 0, len(ms.tcpMonitors))
	for _, tm := range ms.tcpMonitors {
		if tm.Enabled {
			tcpMonitors = append(tcpMonitors, tm)
		}
	}
	ms.mu.RUnlock()

	now := time.Now()
	useAgent := Conf != nil && Conf.MonitorProbeMode == "agent"

	if useAgent {
		ms.scheduleAgentProbes(webMonitors, tcpMonitors, lastProbe, now)
	} else {
		ms.scheduleActiveProbes(webMonitors, tcpMonitors, lastProbe, now)
	}
}

// scheduleActiveProbes Dashboard 主动探测模式
func (ms *MonitorSentinel) scheduleActiveProbes(
	webMonitors []*model.WebMonitor,
	tcpMonitors []*model.TCPMonitor,
	lastProbe map[string]time.Time,
	now time.Time,
) {
	for _, wm := range webMonitors {
		interval := wm.Interval
		if interval == 0 {
			interval = 60
		}
		key := "web:" + strconv.FormatUint(wm.ID, 10)
		last, ok := lastProbe[key]
		if ok && now.Sub(last) < time.Duration(interval)*time.Second {
			continue
		}
		lastProbe[key] = now

		wm := wm
		ms.concurrencySem <- struct{}{}
		go func() {
			defer func() { <-ms.concurrencySem }()
			ms.doWebProbe(wm)
		}()
	}

	for _, tm := range tcpMonitors {
		interval := tm.Interval
		if interval == 0 {
			interval = 60
		}

		// TCP 探测
		if tm.Port > 0 {
			key := "tcp:" + strconv.FormatUint(tm.ID, 10)
			last, ok := lastProbe[key]
			if ok && now.Sub(last) < time.Duration(interval)*time.Second {
				continue
			}
			lastProbe[key] = now

			tm := tm
			ms.concurrencySem <- struct{}{}
			go func() {
				defer func() { <-ms.concurrencySem }()
				ms.doTCPProbe(tm)
			}()
		}

		// ICMP Ping 探测
		if tm.EnablePing {
			key := "ping:" + strconv.FormatUint(tm.ID, 10)
			last, ok := lastProbe[key]
			if ok && now.Sub(last) < time.Duration(interval)*time.Second {
				continue
			}
			lastProbe[key] = now

			tm := tm
			ms.concurrencySem <- struct{}{}
			go func() {
				defer func() { <-ms.concurrencySem }()
				ms.doICMPProbe(tm)
			}()
		}
	}
}

// scheduleAgentProbes Agent 代理探测模式
func (ms *MonitorSentinel) scheduleAgentProbes(
	webMonitors []*model.WebMonitor,
	tcpMonitors []*model.TCPMonitor,
	lastProbe map[string]time.Time,
	now time.Time,
) {
	for _, wm := range webMonitors {
		interval := wm.Interval
		if interval == 0 {
			interval = 60
		}
		servers := ms.getServersForMonitor(wm.Cover, wm.Servers)
		for _, serverID := range servers {
			key := "web:" + strconv.FormatUint(wm.ID, 10) + ":" + strconv.FormatUint(serverID, 10)
			last, ok := lastProbe[key]
			if ok && now.Sub(last) < time.Duration(interval)*time.Second {
				continue
			}
			lastProbe[key] = now
			ms.sendWebProbe(wm, serverID)
		}
	}

	for _, tm := range tcpMonitors {
		interval := tm.Interval
		if interval == 0 {
			interval = 60
		}
		servers := ms.getServersForMonitor(tm.Cover, tm.Servers)
		for _, serverID := range servers {
			if tm.Port > 0 {
				key := "tcp:" + strconv.FormatUint(tm.ID, 10) + ":" + strconv.FormatUint(serverID, 10)
				last, ok := lastProbe[key]
				if ok && now.Sub(last) < time.Duration(interval)*time.Second {
					continue
				}
				lastProbe[key] = now
				ms.sendTCPProbe(tm, serverID)
			}
			if tm.EnablePing {
				key := "ping:" + strconv.FormatUint(tm.ID, 10) + ":" + strconv.FormatUint(serverID, 10)
				last, ok := lastProbe[key]
				if ok && now.Sub(last) < time.Duration(interval)*time.Second {
					continue
				}
				lastProbe[key] = now
				ms.sendPingProbe(tm, serverID)
			}
		}
	}
}

// ===================== 主动探测函数（Dashboard 直接执行） =====================

// doWebProbe Dashboard 主动 HTTP GET 探测
func (ms *MonitorSentinel) doWebProbe(wm *model.WebMonitor) {
	timeout := time.Duration(wm.Timeout) * time.Second
	if timeout <= 0 {
		timeout = 10 * time.Second
	}
	url := wm.URL

	client := &http.Client{
		Timeout: timeout,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse // 不跟随重定向
		},
	}

	start := time.Now()
	resp, err := client.Get(url)
	latency := float64(time.Since(start).Microseconds()) / 1000.0 // ms

	success := err == nil && resp != nil && resp.StatusCode >= 200 && resp.StatusCode < 400
	errMsg := ""
	if err != nil {
		errMsg = err.Error()
	} else if resp != nil && (resp.StatusCode < 200 || resp.StatusCode >= 400) {
		errMsg = "HTTP " + resp.Status
	}
	if resp != nil && resp.Body != nil {
		resp.Body.Close()
	}

	// 存储探测结果
	ms.storeProbeResult(wm.ID, 0, success, latency)

	// 存储历史记录
	history := model.MonitorHistory{
		MonitorID:   wm.ID,
		MonitorType: "web",
		Success:     success,
		Latency:     latency,
		CreatedAt:   time.Now(),
	}
	if !success {
		history.ErrorMessage = errMsg
	}
	if err := DB.Create(&history).Error; err != nil {
		log.Printf("NEZHA>> MonitorSentinel store web history error: %v", err)
	}

	// 告警
	if !success {
		ms.triggerActiveAlert(wm.ID, "web", wm.Name, wm.NotificationGroupID, errMsg, wm, nil)
	}

	log.Printf("NEZHA>> MonitorSentinel active web probe: id=%d url=%s success=%v latency=%.2fms",
		wm.ID, url, success, latency)
}

// doTCPProbe Dashboard 主动 TCP 端口探测
func (ms *MonitorSentinel) doTCPProbe(tm *model.TCPMonitor) {
	timeout := time.Duration(tm.Timeout) * time.Second
	if timeout <= 0 {
		timeout = 10 * time.Second
	}
	target := net.JoinHostPort(tm.Host, strconv.Itoa(int(tm.Port)))

	start := time.Now()
	conn, err := net.DialTimeout("tcp", target, timeout)
	latency := float64(time.Since(start).Microseconds()) / 1000.0 // ms

	success := err == nil
	errMsg := ""
	if err != nil {
		errMsg = err.Error()
	}
	if conn != nil {
		conn.Close()
	}

	ms.storeProbeResult(tm.ID, 0, success, latency)

	history := model.MonitorHistory{
		MonitorID:   tm.ID,
		MonitorType: "tcp",
		Success:     success,
		Latency:     latency,
		CreatedAt:   time.Now(),
	}
	if !success {
		history.ErrorMessage = errMsg
	}
	if err := DB.Create(&history).Error; err != nil {
		log.Printf("NEZHA>> MonitorSentinel store tcp history error: %v", err)
	}

	if !success && !tm.Decommissioned {
		ms.triggerActiveAlert(tm.ID, "tcp", tm.Name, tm.NotificationGroupID, errMsg, nil, tm)
	}

	log.Printf("NEZHA>> MonitorSentinel active tcp probe: id=%d target=%s success=%v latency=%.2fms",
		tm.ID, target, success, latency)
}

// doICMPProbe Dashboard 主动 ICMP Ping 探测
func (ms *MonitorSentinel) doICMPProbe(tm *model.TCPMonitor) {
	timeout := time.Duration(tm.Timeout) * time.Second
	if timeout <= 0 {
		timeout = 10 * time.Second
	}

	ips, err := net.LookupIP(tm.Host)
	if err != nil || len(ips) == 0 {
		log.Printf("NEZHA>> MonitorSentinel ICMP dns resolve error for %s: %v", tm.Host, err)
		ms.storeICMPResult(tm, false, 0, "DNS resolve failed")
		return
	}

	var target net.IP
	for _, ip := range ips {
		if ipv4 := ip.To4(); ipv4 != nil {
			target = ipv4
			break
		}
	}
	if target == nil {
		target = ips[0] // fallback to IPv6
	}

	conn, err := icmp.ListenPacket("ip4:icmp", "0.0.0.0")
	if err != nil {
		// 无 root 权限时 ICMP 不可用，记录为失败
		log.Printf("NEZHA>> MonitorSentinel ICMP listen error (may need root): %v", err)
		ms.storeICMPResult(tm, false, 0, "ICMP requires root/Admin privileges")
		return
	}
	defer conn.Close()

	msg := icmp.Message{
		Type: ipv4.ICMPTypeEcho,
		Code: 0,
		Body: &icmp.Echo{
			ID:   int(tm.ID) & 0xffff,
			Seq:  1,
			Data: []byte("nezha-monitor-icmp"),
		},
	}
	b, err := msg.Marshal(nil)
	if err != nil {
		log.Printf("NEZHA>> MonitorSentinel ICMP marshal error: %v", err)
		ms.storeICMPResult(tm, false, 0, err.Error())
		return
	}

	start := time.Now()
	if _, err := conn.WriteTo(b, &net.IPAddr{IP: target}); err != nil {
		log.Printf("NEZHA>> MonitorSentinel ICMP write error: %v", err)
		ms.storeICMPResult(tm, false, 0, err.Error())
		return
	}

	conn.SetReadDeadline(time.Now().Add(timeout))
	reply := make([]byte, 1500)
	n, _, err := conn.ReadFrom(reply)
	latency := float64(time.Since(start).Microseconds()) / 1000.0 // ms

	if err != nil {
		log.Printf("NEZHA>> MonitorSentinel ICMP read error: %v", err)
		ms.storeICMPResult(tm, false, latency, err.Error())
		return
	}

	rm, err := icmp.ParseMessage(1, reply[:n])
	if err != nil {
		ms.storeICMPResult(tm, false, latency, "parse error")
		return
	}

	success := rm.Type == ipv4.ICMPTypeEchoReply

	ms.storeProbeResult(tm.ID, 0, success, latency)
	history := model.MonitorHistory{
		MonitorID:   tm.ID,
		MonitorType: "tcp", // ICMP 结果记在 tcp 类型下，与 agent 模式一致
		Success:     success,
		Latency:     latency,
		CreatedAt:   time.Now(),
	}
	if !success {
		history.ErrorMessage = "ICMP reply type mismatch"
	}
	DB.Create(&history)

	log.Printf("NEZHA>> MonitorSentinel active icmp probe: id=%d host=%s success=%v latency=%.2fms",
		tm.ID, tm.Host, success, latency)
}

// storeICMPResult 存储 ICMP 探测失败结果
func (ms *MonitorSentinel) storeICMPResult(tm *model.TCPMonitor, success bool, latency float64, errMsg string) {
	ms.storeProbeResult(tm.ID, 0, success, latency)
	history := model.MonitorHistory{
		MonitorID:    tm.ID,
		MonitorType:  "tcp",
		Success:      success,
		Latency:      latency,
		ErrorMessage: errMsg,
		CreatedAt:    time.Now(),
	}
	DB.Create(&history)
}

// triggerActiveAlert 主动探测模式下的告警触发
func (ms *MonitorSentinel) triggerActiveAlert(monitorID uint64, monitorType string, monitorName string, notificationGroupID uint64, errMsg string, webMonitor *model.WebMonitor, tcpMonitor *model.TCPMonitor) {
	if notificationGroupID == 0 {
		return
	}

	ms.failAlertMu.Lock()
	if ms.lastFailAlert[monitorID] == nil {
		ms.lastFailAlert[monitorID] = make(map[uint64]time.Time)
	}
	lastAlert, alerted := ms.lastFailAlert[monitorID][0] // serverID=0 for active mode
	if alerted && time.Since(lastAlert) < 5*time.Minute {
		ms.failAlertMu.Unlock()
		return
	}
	ms.lastFailAlert[monitorID][0] = time.Now()
	ms.failAlertMu.Unlock()

	msg := Localizer.Tf("[%s %s] %s: %s", Localizer.T("Monitor"), monitorName, Localizer.T("probe failed"), errMsg)

	// 获取服务器（用于通知上下文，取任意在线服务器）
	serverMap := ServerShared.GetList()
	var curServer model.Server
	for _, s := range serverMap {
		if s != nil {
			curServer.ID = s.ID
			curServer.Name = s.Name
			curServer.DisplayIndex = s.DisplayIndex
			curServer.Common.UserID = s.GetUserID()
			break
		}
	}

	NotificationShared.SendMonitorNotification(
		notificationGroupID,
		msg,
		"",
		0,
		&curServer,
		webMonitor,
		tcpMonitor,
		"DOWN",
		0,
	)
}

// ===================== Agent 代理探测函数（通过 gRPC 下发） =====================

// getServersForMonitor 获取监控任务需要探测的服务器列表
func (ms *MonitorSentinel) getServersForMonitor(cover uint8, specifiedServers []uint64) []uint64 {
	allServers := ServerShared.GetList()

	if cover == 0 { // CoverAll: 探测所有服务器（除了排除列表中的）
		excludeMap := make(map[uint64]bool, len(specifiedServers))
		for _, id := range specifiedServers {
			excludeMap[id] = true
		}
		var result []uint64
		for id, s := range allServers {
			if s != nil && !excludeMap[id] {
				result = append(result, id)
			}
		}
		return result
	}

	// CoverIgnoreAll: 只探测指定列表中的服务器
	return specifiedServers
}

// sendWebProbe 发送Web探测任务到指定Agent
//
// 注意：nezha-agent 的 TaskTypeHTTPGet 只接受纯 URL 字符串作为 Data，
// 不支持 JSON 格式传递 method/headers/body/timeout。
// 因此这里直接发送 wm.URL，与原版 ServiceSentinel 的 Service.PB() 格式兼容。
// 如需支持 POST/自定义 Header 等高级功能，需要修改 agent 端代码。
func (ms *MonitorSentinel) sendWebProbe(wm *model.WebMonitor, serverID uint64) {
	server, ok := ServerShared.Get(serverID)
	if !ok || server == nil {
		return
	}

	ms.concurrencySem <- struct{}{}
	go func() {
		defer func() { <-ms.concurrencySem }()
		if err := server.SendTask(&pb.Task{
			Id:   wm.ID + monitorTaskIDOffset,
			Type: uint64(model.TaskTypeHTTPGet),
			Data: wm.URL,
		}); err != nil {
			log.Printf("NEZHA>> MonitorSentinel send web probe to server %d error: %v", serverID, err)
		}
	}()
}

// sendTCPProbe 发送TCP探测任务
func (ms *MonitorSentinel) sendTCPProbe(tm *model.TCPMonitor, serverID uint64) {
	server, ok := ServerShared.Get(serverID)
	if !ok || server == nil {
		return
	}

	target := tm.Host + ":" + strconv.Itoa(int(tm.Port))

	ms.concurrencySem <- struct{}{}
	go func() {
		defer func() { <-ms.concurrencySem }()
		if err := server.SendTask(&pb.Task{
			Id:   tm.ID + monitorTaskIDOffset,
			Type: uint64(model.TaskTypeTCPPing),
			Data: target,
		}); err != nil {
			log.Printf("NEZHA>> MonitorSentinel send tcp probe to server %d error: %v", serverID, err)
		}
	}()
}

// sendPingProbe 发送ICMP Ping探测任务
func (ms *MonitorSentinel) sendPingProbe(tm *model.TCPMonitor, serverID uint64) {
	server, ok := ServerShared.Get(serverID)
	if !ok || server == nil {
		return
	}

	ms.concurrencySem <- struct{}{}
	go func() {
		defer func() { <-ms.concurrencySem }()
		if err := server.SendTask(&pb.Task{
			Id:   tm.ID + monitorTaskIDOffset,
			Type: uint64(model.TaskTypeICMPPing),
			Data: tm.Host,
		}); err != nil {
			log.Printf("NEZHA>> MonitorSentinel send ping probe to server %d error: %v", serverID, err)
		}
	}()
}
