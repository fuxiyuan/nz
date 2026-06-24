package controller

import (
	"bytes"
	"io"
	"log"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/goccy/go-json"
	"github.com/xuri/excelize/v2"

	"github.com/nezhahq/nezha/model"
	"github.com/nezhahq/nezha/service/singleton"
)

// ===================== Monitor List with Realtime Status =====================

// WebMonitorWithStatus Web监控带实时状态
type WebMonitorWithStatus struct {
	model.WebMonitor
	Status        string     `json:"status"`          // online/offline
	Latency       float64    `json:"latency"`         // 最新延迟(ms)
	LastCheckedAt *time.Time `json:"last_checked_at"` // 最后检测时间
}

// TCPMonitorWithStatus TCP监控带实时状态
type TCPMonitorWithStatus struct {
	model.TCPMonitor
	Status        string     `json:"status"`          // online/offline
	Latency       float64    `json:"latency"`         // 最新延迟(ms)
	LastCheckedAt *time.Time `json:"last_checked_at"` // 最后检测时间
}

// ===================== Web Monitor =====================

func listWebMonitor(c *gin.Context) ([]WebMonitorWithStatus, error) {
	var ms []*model.WebMonitor
	db := singleton.DB
	if gid := c.Query("group_id"); gid != "" {
		db = db.Where("group_ids_raw LIKE ?", "%"+gid+"%")
	}
	if gid2 := c.Query("group_id2"); gid2 != "" {
		db = db.Where("group_ids_raw LIKE ?", "%"+gid2+"%")
	}
	if q := c.Query("search"); q != "" {
		like := "%" + q + "%"
		db = db.Where("name LIKE ? OR url LIKE ?", like, like)
	}
	if err := db.Find(&ms).Error; err != nil {
		return nil, newGormError("%v", err)
	}

	result := make([]WebMonitorWithStatus, 0, len(ms))
	for _, m := range ms {
		status, latency, lastChecked := singleton.MonitorShared.GetWebMonitorStatus(m.ID)
		result = append(result, WebMonitorWithStatus{
			WebMonitor:    *m,
			Status:        status,
			Latency:       latency,
			LastCheckedAt: lastChecked,
		})
	}
	return result, nil
}

func createWebMonitor(c *gin.Context) (uint64, error) {
	var mf model.WebMonitorForm
	if err := c.ShouldBindJSON(&mf); err != nil {
		return 0, err
	}

	if !isValidMonitorCover(mf.Cover) {
		return 0, singleton.Localizer.ErrorT("invalid cover")
	}

	uid := getUid(c)
	var m model.WebMonitor
	m.UserID = uid
	m.Name = mf.Name
	m.URL = mf.URL
	m.Method = mf.Method
	m.Headers = mf.Headers
	m.Body = mf.Body
	m.Interval = mf.Interval
	m.Timeout = mf.Timeout
	m.Enabled = mf.Enabled
	m.Cover = mf.Cover
	m.Servers = mf.Servers
	m.GroupIDs = mf.GroupIDs
	m.Tags = mf.Tags
	m.NotificationGroupID = mf.NotificationGroupID
	m.EnableTriggerTask = mf.EnableTriggerTask
	m.FailTriggerTasks = mf.FailTriggerTasks
	m.RecoverTriggerTasks = mf.RecoverTriggerTasks

	if err := validateMonitorNotificationGroup(c, m.NotificationGroupID); err != nil {
		return 0, err
	}

	if err := singleton.DB.Create(&m).Error; err != nil {
		return 0, newGormError("%v", err)
	}

	singleton.MonitorShared.UpdateWebMonitor(&m)
	return m.ID, nil
}

func updateWebMonitor(c *gin.Context) (any, error) {
	strID := c.Param("id")
	id, err := strconv.ParseUint(strID, 10, 64)
	if err != nil {
		return nil, err
	}

	var mf model.WebMonitorForm
	if err := c.ShouldBindJSON(&mf); err != nil {
		return nil, err
	}

	if !isValidMonitorCover(mf.Cover) {
		return nil, singleton.Localizer.ErrorT("invalid cover")
	}

	var m model.WebMonitor
	if err := singleton.DB.First(&m, id).Error; err != nil {
		return nil, singleton.Localizer.ErrorT("web monitor id %d does not exist", id)
	}

	if !m.HasPermission(c) {
		return nil, singleton.Localizer.ErrorT("permission denied")
	}

	m.Name = mf.Name
	m.URL = mf.URL
	m.Method = mf.Method
	m.Headers = mf.Headers
	m.Body = mf.Body
	m.Interval = mf.Interval
	m.Timeout = mf.Timeout
	m.Enabled = mf.Enabled
	m.Cover = mf.Cover
	m.Servers = mf.Servers
	m.GroupIDs = mf.GroupIDs
	m.Tags = mf.Tags
	m.NotificationGroupID = mf.NotificationGroupID
	m.EnableTriggerTask = mf.EnableTriggerTask
	m.FailTriggerTasks = mf.FailTriggerTasks
	m.RecoverTriggerTasks = mf.RecoverTriggerTasks

	if err := validateMonitorNotificationGroup(c, m.NotificationGroupID); err != nil {
		return nil, err
	}

	if err := singleton.DB.Save(&m).Error; err != nil {
		return nil, newGormError("%v", err)
	}

	singleton.MonitorShared.UpdateWebMonitor(&m)
	return nil, nil
}

func batchDeleteWebMonitor(c *gin.Context) (any, error) {
	var ids []uint64
	if err := c.ShouldBindJSON(&ids); err != nil {
		return nil, err
	}

	for _, id := range ids {
		var wm model.WebMonitor
		if err := singleton.DB.First(&wm, id).Error; err != nil {
			continue
		}
		if !wm.HasPermission(c) {
			return nil, singleton.Localizer.ErrorT("permission denied")
		}
	}

	if err := singleton.DB.Unscoped().Delete(&model.WebMonitor{}, "id in (?)", ids).Error; err != nil {
		return nil, err
	}

	singleton.MonitorShared.DeleteWebMonitors(ids)
	return nil, nil
}

// ===================== TCP Monitor =====================

func listTCPMonitor(c *gin.Context) ([]TCPMonitorWithStatus, error) {
	var ms []*model.TCPMonitor
	db := singleton.DB
	if gid := c.Query("group_id"); gid != "" {
		db = db.Where("group_ids_raw LIKE ?", "%"+gid+"%")
	}
	if gid2 := c.Query("group_id2"); gid2 != "" {
		db = db.Where("group_ids_raw LIKE ?", "%"+gid2+"%")
	}
	if q := c.Query("search"); q != "" {
		like := "%" + q + "%"
		db = db.Where("name LIKE ? OR host LIKE ?", like, like)
	}
	if err := db.Find(&ms).Error; err != nil {
		return nil, newGormError("%v", err)
	}

	result := make([]TCPMonitorWithStatus, 0, len(ms))
	for _, m := range ms {
		status, latency, _, lastChecked := singleton.MonitorShared.GetTCPMonitorStatus(m.ID)
		result = append(result, TCPMonitorWithStatus{
			TCPMonitor:    *m,
			Status:        status,
			Latency:       latency,
			LastCheckedAt: lastChecked,
		})
	}
	return result, nil
}

func createTCPMonitor(c *gin.Context) (uint64, error) {
	var mf model.TCPMonitorForm
	if err := c.ShouldBindJSON(&mf); err != nil {
		return 0, err
	}

	if !isValidMonitorCover(mf.Cover) {
		return 0, singleton.Localizer.ErrorT("invalid cover")
	}

	uid := getUid(c)
	var m model.TCPMonitor
	m.UserID = uid
	m.Name = mf.Name
	m.Host = mf.Host
	m.Port = mf.Port
	m.EnablePing = mf.EnablePing
	m.Interval = mf.Interval
	m.Timeout = mf.Timeout
	m.Enabled = mf.Enabled
	m.Cover = mf.Cover
	m.Servers = mf.Servers
	m.GroupIDs = mf.GroupIDs
	m.Tags = mf.Tags
	m.NotificationGroupID = mf.NotificationGroupID
	m.EnableTriggerTask = mf.EnableTriggerTask
	m.FailTriggerTasks = mf.FailTriggerTasks
	m.RecoverTriggerTasks = mf.RecoverTriggerTasks

	if err := validateMonitorNotificationGroup(c, m.NotificationGroupID); err != nil {
		return 0, err
	}

	if err := singleton.DB.Create(&m).Error; err != nil {
		return 0, newGormError("%v", err)
	}

	singleton.MonitorShared.UpdateTCPMonitor(&m)
	return m.ID, nil
}

func updateTCPMonitor(c *gin.Context) (any, error) {
	strID := c.Param("id")
	id, err := strconv.ParseUint(strID, 10, 64)
	if err != nil {
		return nil, err
	}

	var mf model.TCPMonitorForm
	if err := c.ShouldBindJSON(&mf); err != nil {
		return nil, err
	}

	if !isValidMonitorCover(mf.Cover) {
		return nil, singleton.Localizer.ErrorT("invalid cover")
	}

	var m model.TCPMonitor
	if err := singleton.DB.First(&m, id).Error; err != nil {
		return nil, singleton.Localizer.ErrorT("tcp monitor id %d does not exist", id)
	}

	if !m.HasPermission(c) {
		return nil, singleton.Localizer.ErrorT("permission denied")
	}

	m.Name = mf.Name
	m.Host = mf.Host
	m.Port = mf.Port
	m.EnablePing = mf.EnablePing
	m.Interval = mf.Interval
	m.Timeout = mf.Timeout
	m.Enabled = mf.Enabled
	m.Cover = mf.Cover
	m.Servers = mf.Servers
	m.GroupIDs = mf.GroupIDs
	m.Tags = mf.Tags
	m.NotificationGroupID = mf.NotificationGroupID
	m.EnableTriggerTask = mf.EnableTriggerTask
	m.FailTriggerTasks = mf.FailTriggerTasks
	m.RecoverTriggerTasks = mf.RecoverTriggerTasks

	if err := validateMonitorNotificationGroup(c, m.NotificationGroupID); err != nil {
		return nil, err
	}

	if err := singleton.DB.Save(&m).Error; err != nil {
		return nil, newGormError("%v", err)
	}

	singleton.MonitorShared.UpdateTCPMonitor(&m)
	return nil, nil
}

func batchDeleteTCPMonitor(c *gin.Context) (any, error) {
	var ids []uint64
	if err := c.ShouldBindJSON(&ids); err != nil {
		return nil, err
	}

	for _, id := range ids {
		var tm model.TCPMonitor
		if err := singleton.DB.First(&tm, id).Error; err != nil {
			continue
		}
		if !tm.HasPermission(c) {
			return nil, singleton.Localizer.ErrorT("permission denied")
		}
	}

	if err := singleton.DB.Unscoped().Delete(&model.TCPMonitor{}, "id in (?)", ids).Error; err != nil {
		return nil, err
	}

	singleton.MonitorShared.DeleteTCPMonitors(ids)
	return nil, nil
}

// ===================== Monitor History =====================

func getWebMonitorHistory(c *gin.Context) (*model.MonitorHistoryResponse, error) {
	idStr := c.Param("id")
	monitorID, err := strconv.ParseUint(idStr, 10, 64)
	if err != nil {
		return nil, err
	}

	var wm model.WebMonitor
	if err := singleton.DB.First(&wm, monitorID).Error; err != nil {
		return nil, singleton.Localizer.ErrorT("web monitor not found")
	}

	if !wm.HasPermission(c) {
		return nil, singleton.Localizer.ErrorT("permission denied")
	}

	return queryMonitorHistory(monitorID, "web", wm.Name)
}

func getTCPMonitorHistory(c *gin.Context) (*model.MonitorHistoryResponse, error) {
	idStr := c.Param("id")
	monitorID, err := strconv.ParseUint(idStr, 10, 64)
	if err != nil {
		return nil, err
	}

	var tm model.TCPMonitor
	if err := singleton.DB.First(&tm, monitorID).Error; err != nil {
		return nil, singleton.Localizer.ErrorT("tcp monitor not found")
	}

	if !tm.HasPermission(c) {
		return nil, singleton.Localizer.ErrorT("permission denied")
	}

	return queryMonitorHistory(monitorID, "tcp", tm.Name)
}

func queryMonitorHistory(monitorID uint64, monitorType string, monitorName string) (*model.MonitorHistoryResponse, error) {
	since := time.Now().Add(-24 * time.Hour)

	var histories []model.MonitorHistory
	if err := singleton.DB.Where("monitor_id = ? AND monitor_type = ? AND created_at >= ?",
		monitorID, monitorType, since).
		Order("server_id, created_at").
		Find(&histories).Error; err != nil {
		return nil, err
	}

	response := &model.MonitorHistoryResponse{
		MonitorID:   monitorID,
		MonitorName: monitorName,
		MonitorType: monitorType,
		Servers:     make([]model.ServerMonitorStats, 0),
	}

	serverMap := singleton.ServerShared.GetList()
	grouped := make(map[uint64][]model.MonitorHistory)
	for _, h := range histories {
		grouped[h.ServerID] = append(grouped[h.ServerID], h)
	}

	for serverID, records := range grouped {
		serverName := "Dashboard"
		if serverID > 0 {
			if server, ok := serverMap[serverID]; ok {
				serverName = server.Name
			} else {
				continue
			}
		} else {
			// active probe mode: ServerID=0 means Dashboard itself
			serverName = "Dashboard (Active Probe)"
		}

		stats := model.ServerMonitorStats{
			ServerID:   serverID,
			ServerName: serverName,
		}

		var totalLatency float64
		var totalUp, totalDown uint64
		dps := make([]model.DataPoint, 0, len(records))

		for _, r := range records {
			status := uint8(0)
			if r.Success {
				status = 1
				totalUp++
			} else {
				totalDown++
			}
			totalLatency += r.Latency

			dps = append(dps, model.DataPoint{
				Timestamp: r.CreatedAt.Unix() * 1000,
				Delay:     r.Latency,
				Status:    status,
			})
		}

		var avgLatency float64
		if len(records) > 0 {
			avgLatency = totalLatency / float64(len(records))
		}

		var upPercent float32
		if totalUp+totalDown > 0 {
			upPercent = float32(totalUp) / float32(totalUp+totalDown) * 100
		} else {
			upPercent = 100
		}

		stats.Stats = model.MonitorHistorySummary{
			AvgLatency:  avgLatency,
			UpPercent:   upPercent,
			TotalUp:     totalUp,
			TotalDown:   totalDown,
			DataPoints:  dps,
		}

		response.Servers = append(response.Servers, stats)
	}

	return response, nil
}

// ===================== Helpers =====================

const (
	MonitorCoverAll       = 0
	MonitorCoverIgnoreAll = 1
)

func isValidMonitorCover(cover uint8) bool {
	return cover == MonitorCoverAll || cover == MonitorCoverIgnoreAll
}

func validateMonitorNotificationGroup(c *gin.Context, nid uint64) error {
	if nid == 0 {
		return nil
	}
	return assertOwnsNotificationGroup(c, nid)
}

// encodeWebMonitorTask 编码HTTP监控任务数据为JSON字符串
func encodeWebMonitorTask(wm *model.WebMonitor) (string, error) {
	taskData := model.WebMonitorTaskData{
		URL:     wm.URL,
		Method:  wm.Method,
		Headers: wm.Headers,
		Body:    wm.Body,
		Timeout: wm.Timeout,
	}

	data, err := json.Marshal(taskData)
	if err != nil {
		return "", err
	}
	return string(data), nil
}

// ===================== TCP Monitor Decommission =====================

// decommissionTCPMonitor 下线TCP监控（手工操作）
func decommissionTCPMonitor(c *gin.Context) (any, error) {
	strID := c.Param("id")
	id, err := strconv.ParseUint(strID, 10, 64)
	if err != nil {
		return nil, err
	}

	var tm model.TCPMonitor
	if err := singleton.DB.First(&tm, id).Error; err != nil {
		return nil, singleton.Localizer.ErrorT("tcp monitor id %d does not exist", id)
	}

	if !tm.HasPermission(c) {
		return nil, singleton.Localizer.ErrorT("permission denied")
	}

	// 只有离线状态且未下线的才能下线
	if tm.Decommissioned {
		return nil, singleton.Localizer.ErrorT("tcp monitor is already decommissioned")
	}
	status, _, _, _ := singleton.MonitorShared.GetTCPMonitorStatus(id)
	if status != "offline" {
		return nil, singleton.Localizer.ErrorT("only offline tcp monitor can be decommissioned")
	}

	tm.Decommissioned = true
	if err := singleton.DB.Save(&tm).Error; err != nil {
		return nil, newGormError("%v", err)
	}

	singleton.MonitorShared.UpdateTCPMonitor(&tm)
	return nil, nil
}

// recommissionTCPMonitor 上线TCP监控（手工操作）
func recommissionTCPMonitor(c *gin.Context) (any, error) {
	strID := c.Param("id")
	id, err := strconv.ParseUint(strID, 10, 64)
	if err != nil {
		return nil, err
	}

	var tm model.TCPMonitor
	if err := singleton.DB.First(&tm, id).Error; err != nil {
		return nil, singleton.Localizer.ErrorT("tcp monitor id %d does not exist", id)
	}

	if !tm.HasPermission(c) {
		return nil, singleton.Localizer.ErrorT("permission denied")
	}

	tm.Decommissioned = false
	if err := singleton.DB.Save(&tm).Error; err != nil {
		return nil, newGormError("%v", err)
	}

	singleton.MonitorShared.UpdateTCPMonitor(&tm)
	return nil, nil
}

// batchDecommissionTCPMonitor 批量下线TCP监控
// 只有处于离线状态且未下线的设备才能被下线
func batchDecommissionTCPMonitor(c *gin.Context) (any, error) {
	var ids []uint64
	if err := c.ShouldBindJSON(&ids); err != nil {
		return nil, err
	}

	for _, id := range ids {
		var tm model.TCPMonitor
		if err := singleton.DB.First(&tm, id).Error; err != nil {
			continue
		}
		if !tm.HasPermission(c) {
			return nil, singleton.Localizer.ErrorT("permission denied")
		}
		// 跳过已下线的
		if tm.Decommissioned {
			continue
		}
		status, _, _, _ := singleton.MonitorShared.GetTCPMonitorStatus(id)
		if status != "offline" {
			continue // 只有离线的才能下线
		}
		tm.Decommissioned = true
		if err := singleton.DB.Save(&tm).Error; err != nil {
			return nil, newGormError("%v", err)
		}
		singleton.MonitorShared.UpdateTCPMonitor(&tm)
	}

	return nil, nil
}

// batchRecommissionTCPMonitor 批量上线TCP监控
// 只有已下线且探测到在线的设备才能被上线
func batchRecommissionTCPMonitor(c *gin.Context) (any, error) {
	var ids []uint64
	if err := c.ShouldBindJSON(&ids); err != nil {
		return nil, err
	}

	for _, id := range ids {
		var tm model.TCPMonitor
		if err := singleton.DB.First(&tm, id).Error; err != nil {
			continue
		}
		if !tm.HasPermission(c) {
			return nil, singleton.Localizer.ErrorT("permission denied")
		}
		// 跳过未下线的
		if !tm.Decommissioned {
			continue
		}
		// 只有探测到在线才能上线
		status, _, _, _ := singleton.MonitorShared.GetTCPMonitorStatus(id)
		if status != "online" {
			continue
		}
		tm.Decommissioned = false
		if err := singleton.DB.Save(&tm).Error; err != nil {
			return nil, newGormError("%v", err)
		}
		singleton.MonitorShared.UpdateTCPMonitor(&tm)
	}

	return nil, nil
}

// ===================== Batch Import =====================

// WebMonitorImportItem Excel导入的Web监控项
type WebMonitorImportItem struct {
	Name       string  `json:"name"`
	URL        string  `json:"url"`
	Method     string  `json:"method"`
	Interval   uint64  `json:"interval"`
	Timeout    float32 `json:"timeout"`
	Enabled    bool    `json:"enabled"`
	GroupIDs   string  `json:"group_ids"`    // 逗号分隔的分组ID
	NotifyGID  string  `json:"notification_group_id"`
}

// TCPMonitorImportItem Excel导入的TCP监控项
type TCPMonitorImportItem struct {
	Name      string  `json:"name"`
	Host      string  `json:"host"`
	Port      uint16  `json:"port"`
	EnablePing bool    `json:"enable_ping"`
	Interval  uint64  `json:"interval"`
	Timeout   float32 `json:"timeout"`
	Enabled   bool    `json:"enabled"`
	GroupIDs  string  `json:"group_ids"`
	NotifyGID string  `json:"notification_group_id"`
}

// ===================== Template Download =====================

// createMonitorTemplateSheet 创建监控导入模板的公用"填写说明"sheet
func createMonitorTemplateSheet(f *excelize.File, sheetName string, headers []string, required []bool, example []string, descs []string) {
	// 样式定义
	titleStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Bold: true, Size: 14, Color: "333333"},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center"},
	})
	sectionStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Bold: true, Size: 11, Color: "1F4E79"},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center"},
	})
	requiredStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Color: "FF0000", Bold: true, Size: 11},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", WrapText: true},
	})
	normalStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Color: "333333", Size: 11},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", WrapText: true},
	})
	noteStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Color: "666666", Size: 10, Italic: true},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", WrapText: true},
	})

	index, _ := f.NewSheet(sheetName)
	f.SetActiveSheet(index)

	f.SetCellValue(sheetName, "A1", "监控批量导入模板")
	f.SetCellStyle(sheetName, "A1", "A1", titleStyle)
	f.SetRowHeight(sheetName, 1, 30)

	f.SetCellValue(sheetName, "A3", "📋 填写说明")
	f.SetCellStyle(sheetName, "A3", "A3", sectionStyle)
	f.SetRowHeight(sheetName, 3, 22)

	f.SetCellValue(sheetName, "A4", "请切换到「数据」工作表填写监控信息。")
	f.SetCellStyle(sheetName, "A4", "A4", normalStyle)
	f.SetRowHeight(sheetName, 4, 20)

	f.SetCellValue(sheetName, "A6", "字段说明：")
	f.SetCellStyle(sheetName, "A6", "A6", sectionStyle)

	row := 7
	for i, h := range headers {
		cell := "A" + strconv.Itoa(row)
		descCell := "B" + strconv.Itoa(row)
		if required[i] {
			f.SetCellValue(sheetName, cell, h+"（必填）")
			f.SetCellStyle(sheetName, cell, cell, requiredStyle)
		} else {
			f.SetCellValue(sheetName, cell, h+"（可选）")
			f.SetCellStyle(sheetName, cell, cell, normalStyle)
		}
		f.SetCellValue(sheetName, descCell, descs[i])
		f.SetCellStyle(sheetName, descCell, descCell, normalStyle)
		f.SetRowHeight(sheetName, row, 20)
		row++
	}

	row++
	f.SetCellValue(sheetName, "A"+strconv.Itoa(row), "💡 提示：红色字体为必填字段，黑色为可选字段。蓝色文字为默认值。")
	f.SetCellStyle(sheetName, "A"+strconv.Itoa(row), "A"+strconv.Itoa(row), noteStyle)
	f.SetRowHeight(sheetName, row, 22)

	row += 2
	f.SetCellValue(sheetName, "A"+strconv.Itoa(row), "示例数据（可直接复制到数据表）：")
	f.SetCellStyle(sheetName, "A"+strconv.Itoa(row), "A"+strconv.Itoa(row), sectionStyle)

	row++
	// Write example headers
	col := 'A'
	for _, h := range headers {
		cell := string(col) + strconv.Itoa(row)
		f.SetCellValue(sheetName, cell, h)
		col++
	}
	// Write example values
	row++
	col = 'A'
	for _, v := range example {
		cell := string(col) + strconv.Itoa(row)
		f.SetCellValue(sheetName, cell, v)
		col++
	}

	f.SetColWidth(sheetName, "A", "A", 30)
	f.SetColWidth(sheetName, "B", "B", 40)
}

// createMonitorDataSheet 创建监控导入模板的"数据"sheet
func createMonitorDataSheet(f *excelize.File, sheetName string, headers []string, required []bool, example []string) {
	index, _ := f.NewSheet(sheetName)
	// Put data sheet first (Sheet1), instructions second
	f.SetActiveSheet(index)

	requiredStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Color: "FF0000", Bold: true, Size: 11},
		Fill: excelize.Fill{Type: "pattern", Color: []string{"FFF0F0"}, Pattern: 1},
		Border: []excelize.Border{
			{Type: "bottom", Color: "CCCCCC", Style: 1},
		},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	optionalStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Color: "333333", Size: 11},
		Fill: excelize.Fill{Type: "pattern", Color: []string{"FAFAFA"}, Pattern: 1},
		Border: []excelize.Border{
			{Type: "bottom", Color: "CCCCCC", Style: 1},
		},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	exampleStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Color: "1F4E79", Size: 11},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})

	// Headers
	col := 'A'
	for i, h := range headers {
		cell, _ := excelize.CoordinatesToCellName(int(col-'A'+1), 1)
		f.SetCellValue(sheetName, cell, h)
		if required[i] {
			f.SetCellStyle(sheetName, cell, cell, requiredStyle)
		} else {
			f.SetCellStyle(sheetName, cell, cell, optionalStyle)
		}
		col++
	}
	f.SetRowHeight(sheetName, 1, 28)

	// Example row
	col = 'A'
	for _, v := range example {
		cell, _ := excelize.CoordinatesToCellName(int(col-'A'+1), 2)
		f.SetCellValue(sheetName, cell, v)
		f.SetCellStyle(sheetName, cell, cell, exampleStyle)
		col++
	}
	f.SetRowHeight(sheetName, 2, 22)

	// Set column widths
	col = 'A'
	for range headers {
		f.SetColWidth(sheetName, string(col), string(col), 18)
		col++
	}
}

// downloadWebMonitorTemplate 下载Web监控导入模板
func downloadWebMonitorTemplate(c *gin.Context) (any, error) {
	f := excelize.NewFile()

	headers := []string{"名称", "URL", "请求方法", "探测间隔(秒)", "超时时间(秒)"}
	required := []bool{true, true, false, false, false}
	example := []string{"示例监控", "https://example.com/health", "GET", "60", "10"}
	descs := []string{
		"监控项名称，用于标识该监控，例如「官网首页」「API健康检查」",
		"要探测的URL地址，必须以 http:// 或 https:// 开头",
		"HTTP请求方法，默认 GET。可选值：GET / POST",
		"两次探测之间的间隔时间，默认 60 秒，最小 10 秒",
		"单次探测的超时时间，默认 10 秒",
	}

	createMonitorDataSheet(f, "数据", headers, required, example)
	createMonitorTemplateSheet(f, "填写说明", headers, required, example, descs)
	f.DeleteSheet("Sheet1") // 最后删，excelize 不允许删唯一 sheet

	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		return nil, err
	}

	c.Header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	c.Header("Content-Disposition", "attachment; filename=web-monitor-template.xlsx")
	c.Data(200, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buf.Bytes())
	return nil, nil
}

// downloadTCPMonitorTemplate 下载TCP监控导入模板
func downloadTCPMonitorTemplate(c *gin.Context) (any, error) {
	f := excelize.NewFile()

	headers := []string{"名称", "主机地址", "端口", "启用Ping", "探测间隔(秒)", "超时时间(秒)"}
	required := []bool{true, true, true, false, false, false}
	example := []string{"示例设备", "192.168.1.1", "80", "是", "60", "10"}
	descs := []string{
		"监控项名称，用于标识该监控，例如「核心交换机」「数据库服务器」",
		"目标设备的IP地址或域名，例如 192.168.1.1 或 db.example.com",
		"TCP端口号，例如 80（HTTP）、443（HTTPS）、3306（MySQL）",
		"是否同时进行ICMP Ping检测，默认否。可选值：是 / 否 / true / false",
		"两次探测之间的间隔时间，默认 60 秒，最小 10 秒",
		"单次探测的超时时间，默认 10 秒",
	}

	createMonitorDataSheet(f, "数据", headers, required, example)
	createMonitorTemplateSheet(f, "填写说明", headers, required, example, descs)
	f.DeleteSheet("Sheet1") // 最后删，excelize 不允许删唯一 sheet

	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		return nil, err
	}

	c.Header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	c.Header("Content-Disposition", "attachment; filename=tcp-monitor-template.xlsx")
	c.Data(200, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buf.Bytes())
	return nil, nil
}

// batchImportWebMonitor 批量导入Web监控（Excel）
func batchImportWebMonitor(c *gin.Context) (any, error) {
	file, _, err := c.Request.FormFile("file")
	if err != nil {
		return nil, singleton.Localizer.ErrorT("failed to read upload file")
	}
	defer file.Close()

	data, err := io.ReadAll(file)
	if err != nil {
		return nil, err
	}

	f, err := excelize.OpenReader(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	defer f.Close()

	// 优先读取"数据"sheet，否则读第一个sheet
	sheetName := "数据"
	if idx, _ := f.GetSheetIndex(sheetName); idx == -1 {
		sheetName = f.GetSheetName(0)
	}

	rows, err := f.GetRows(sheetName)
	if err != nil {
		return nil, err
	}

	uid := getUid(c)
	var created int

	for i, row := range rows {
		if i == 0 {
			continue // 跳过表头
		}
		if len(row) < 2 {
			continue
		}
		name := strings.TrimSpace(row[0])
		urlVal := strings.TrimSpace(row[1])
		if name == "" || urlVal == "" {
			continue // 必填字段为空
		}

		method := "GET"
		if len(row) > 2 && strings.TrimSpace(row[2]) != "" {
			method = strings.TrimSpace(row[2])
		}
		interval := uint64(60)
		if len(row) > 3 && strings.TrimSpace(row[3]) != "" {
			v, _ := strconv.ParseUint(strings.TrimSpace(row[3]), 10, 64)
			if v >= 10 {
				interval = v
			}
		}
		timeout := float32(10)
		if len(row) > 4 && strings.TrimSpace(row[4]) != "" {
			v, _ := strconv.ParseFloat(strings.TrimSpace(row[4]), 32)
			if v > 0 {
				timeout = float32(v)
			}
		}

		m := model.WebMonitor{
			Common: model.Common{UserID: uid},
			Name:   name,
			URL:    urlVal,
			Method: method,
			Interval: interval,
			Timeout:  timeout,
			Enabled:  true,
			Cover:   0,
		}

		if err := singleton.DB.Create(&m).Error; err != nil {
			log.Printf("NEZHA>> batch import web monitor error: %v", err)
			continue
		}
		singleton.MonitorShared.UpdateWebMonitor(&m)
		created++
	}

	return gin.H{"created": created}, nil
}

// batchImportTCPMonitor 批量导入TCP监控（Excel）
func batchImportTCPMonitor(c *gin.Context) (any, error) {
	file, _, err := c.Request.FormFile("file")
	if err != nil {
		return nil, singleton.Localizer.ErrorT("failed to read upload file")
	}
	defer file.Close()

	data, err := io.ReadAll(file)
	if err != nil {
		return nil, err
	}

	f, err := excelize.OpenReader(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	defer f.Close()

	// 优先读取"数据"sheet，否则读第一个sheet
	sheetName := "数据"
	if idx, _ := f.GetSheetIndex(sheetName); idx == -1 {
		sheetName = f.GetSheetName(0)
	}

	rows, err := f.GetRows(sheetName)
	if err != nil {
		return nil, err
	}

	uid := getUid(c)
	var created int

	for i, row := range rows {
		if i == 0 {
			continue // 跳过表头
		}
		if len(row) < 3 {
			continue
		}
		name := strings.TrimSpace(row[0])
		host := strings.TrimSpace(row[1])
		if name == "" || host == "" {
			continue // 必填字段为空
		}
		port := uint16(0)
		if len(row) > 2 && strings.TrimSpace(row[2]) != "" {
			v, _ := strconv.ParseUint(strings.TrimSpace(row[2]), 10, 16)
			port = uint16(v)
		}
		enablePing := false
		if len(row) > 3 && strings.TrimSpace(row[3]) != "" {
			v := strings.TrimSpace(row[3])
			enablePing = v == "true" || v == "1" || v == "是"
		}
		interval := uint64(60)
		if len(row) > 4 && strings.TrimSpace(row[4]) != "" {
			v, _ := strconv.ParseUint(strings.TrimSpace(row[4]), 10, 64)
			if v >= 10 {
				interval = v
			}
		}
		timeout := float32(10)
		if len(row) > 5 && strings.TrimSpace(row[5]) != "" {
			v, _ := strconv.ParseFloat(strings.TrimSpace(row[5]), 32)
			if v > 0 {
				timeout = float32(v)
			}
		}

		m := model.TCPMonitor{
			Common:   model.Common{UserID: uid},
			Name:       name,
			Host:       host,
			Port:       port,
			EnablePing: enablePing,
			Interval:   interval,
			Timeout:    timeout,
			Enabled:    true,
			Cover:      0,
		}

		if err := singleton.DB.Create(&m).Error; err != nil {
			log.Printf("NEZHA>> batch import tcp monitor error: %v", err)
			continue
		}
		singleton.MonitorShared.UpdateTCPMonitor(&m)
		created++
	}

	return gin.H{"created": created}, nil
}
