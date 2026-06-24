package model

import (
	"fmt"
	"log"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/goccy/go-json"
	"gorm.io/gorm"
)

// WebMonitor Web服务监控任务
type WebMonitor struct {
	Common
	Name                string   `json:"name"`
	URL                 string   `json:"url"`
	Method              string   `json:"method"`               // GET / POST
	HeadersRaw          string   `json:"-"`
	Body                string   `json:"body,omitempty"`       // POST请求体
	Interval            uint64   `json:"interval"`             // 探测间隔(秒)
	Timeout             float32  `json:"timeout"`              // 超时时间(秒)
	Enabled             bool     `json:"enabled"`              // 是否启用
	Cover               uint8    `json:"cover"`                // 0:CoverAll 1:CoverIgnoreAll
	ServersRaw          string   `json:"-"`                    // JSON存储server ID列表
	GroupIDsRaw         string   `json:"-"`                    // JSON存储分组ID列表
	TagsRaw             string   `json:"-"`                    // JSON存储标签列表
	NotificationGroupID uint64   `json:"notification_group_id"` // 告警通知组ID
	EnableTriggerTask   bool     `gorm:"default:false" json:"enable_trigger_task"`
	FailTriggerTasksRaw    string `gorm:"default:'[]'" json:"-"`
	RecoverTriggerTasksRaw string `gorm:"default:'[]'" json:"-"`

	Headers              map[string]string `gorm:"-" json:"headers"`
	Servers              []uint64        `gorm:"-" json:"servers"`
	GroupIDs             []uint64        `gorm:"-" json:"group_ids"`
	Tags                 []string        `gorm:"-" json:"tags"`
	FailTriggerTasks     []uint64        `gorm:"-" json:"fail_trigger_tasks"`
	RecoverTriggerTasks  []uint64        `gorm:"-" json:"recover_trigger_tasks"`
}

// TCPMonitor TCP设备监控任务
type TCPMonitor struct {
	Common
	Name                string   `json:"name"`
	Host                string   `json:"host"`
	Port                uint16   `json:"port"`                // TCP端口
	EnablePing          bool     `json:"enable_ping"`         // 是否启用ICMP Ping
	Interval            uint64   `json:"interval"`            // 探测间隔(秒)
	Timeout             float32  `json:"timeout"`             // 超时时间(秒)
	Enabled             bool     `json:"enabled"`             // 是否启用
	Decommissioned     bool     `json:"decommissioned"`     // 是否手工下线
	Cover               uint8    `json:"cover"`               // 0:CoverAll 1:CoverIgnoreAll
	ServersRaw          string   `json:"-"`
	GroupIDsRaw         string   `json:"-"`
	TagsRaw             string   `json:"-"`                    // JSON存储标签列表
	NotificationGroupID uint64   `json:"notification_group_id"`
	EnableTriggerTask   bool     `gorm:"default:false" json:"enable_trigger_task"`
	FailTriggerTasksRaw    string `gorm:"default:'[]'" json:"-"`
	RecoverTriggerTasksRaw string `gorm:"default:'[]'" json:"-"`

	Servers              []uint64 `gorm:"-" json:"servers"`
	GroupIDs             []uint64 `gorm:"-" json:"group_ids"`
	Tags                 []string `gorm:"-" json:"tags"`
	FailTriggerTasks     []uint64 `gorm:"-" json:"fail_trigger_tasks"`
	RecoverTriggerTasks  []uint64 `gorm:"-" json:"recover_trigger_tasks"`
}

// MonitorHistory 探测历史记录（Web和TCP共用）
type MonitorHistory struct {
	ID           uint64    `gorm:"primaryKey" json:"id"`
	MonitorID    uint64    `gorm:"index" json:"monitor_id"`
	MonitorType  string    `gorm:"index;type:varchar(16)" json:"monitor_type"` // "web" / "tcp"
	ServerID     uint64    `gorm:"index" json:"server_id"`
	Success      bool      `json:"success"`
	Latency      float64   `json:"latency"` // 延迟(ms)
	ErrorMessage string    `json:"error_message,omitempty"`
	CreatedAt    time.Time `gorm:"index;<-:create" json:"created_at"`
}

// WebMonitorForm 前端创建/编辑表单
type WebMonitorForm struct {
	Name                 string            `json:"name"`
	URL                  string            `json:"url"`
	Method               string            `json:"method"`
	Headers              map[string]string `json:"headers"`
	Body                 string            `json:"body,omitempty"`
	Interval             uint64            `json:"interval"`
	Timeout              float32           `json:"timeout"`
	Enabled              bool              `json:"enabled"`
	Cover                uint8             `json:"cover"`
	Servers              []uint64          `json:"servers"`
	GroupIDs             []uint64          `json:"group_ids"`
	Tags                 []string          `json:"tags"` // 标签
	NotificationGroupID  uint64            `json:"notification_group_id"`
	EnableTriggerTask    bool              `json:"enable_trigger_task"`
	FailTriggerTasks     []uint64          `json:"fail_trigger_tasks"`
	RecoverTriggerTasks  []uint64          `json:"recover_trigger_tasks"`
}

// TCPMonitorForm 前端创建/编辑表单
type TCPMonitorForm struct {
	Name                 string   `json:"name"`
	Host                 string   `json:"host"`
	Port                 uint16   `json:"port"`
	EnablePing           bool     `json:"enable_ping"`
	Interval             uint64   `json:"interval"`
	Timeout              float32  `json:"timeout"`
	Enabled              bool     `json:"enabled"`
	Cover                uint8    `json:"cover"`
	Servers              []uint64 `json:"servers"`
	GroupIDs             []uint64 `json:"group_ids"`
	Tags                 []string `json:"tags"` // 标签
	NotificationGroupID  uint64   `json:"notification_group_id"`
	EnableTriggerTask    bool     `json:"enable_trigger_task"`
	FailTriggerTasks     []uint64 `json:"fail_trigger_tasks"`
	RecoverTriggerTasks  []uint64 `json:"recover_trigger_tasks"`
}

// MonitorHistoryResponse 历史记录响应
type MonitorHistoryResponse struct {
	MonitorID   uint64                `json:"monitor_id"`
	MonitorName string                `json:"monitor_name"`
	MonitorType string                `json:"monitor_type"`
	Servers     []ServerMonitorStats  `json:"servers"`
}

// ServerMonitorStats 单台服务器的监控统计
type ServerMonitorStats struct {
	ServerID   uint64               `json:"server_id"`
	ServerName string               `json:"server_name"`
	Stats      MonitorHistorySummary `json:"stats"`
}

// MonitorHistorySummary 历史统计摘要
type MonitorHistorySummary struct {
	AvgLatency  float64     `json:"avg_latency"`
	UpPercent   float32     `json:"up_percent"`
	TotalUp     uint64      `json:"total_up"`
	TotalDown   uint64      `json:"total_down"`
	DataPoints  []DataPoint `json:"data_points"`
}

// WebMonitorTaskData HTTP监控下发到Agent的任务数据(JSON编码)
type WebMonitorTaskData struct {
	URL     string            `json:"url"`
	Method  string            `json:"method"`
	Headers map[string]string `json:"headers,omitempty"`
	Body    string            `json:"body,omitempty"`
	Timeout float32           `json:"timeout"`
}

// ===================== GORM Hooks =====================

func (wm *WebMonitor) BeforeSave(tx *gorm.DB) error {
	if data, err := json.Marshal(wm.Headers); err != nil {
		return err
	} else {
		wm.HeadersRaw = string(data)
	}
	if data, err := json.Marshal(wm.Servers); err != nil {
		return err
	} else {
		wm.ServersRaw = string(data)
	}
	if data, err := json.Marshal(wm.GroupIDs); err != nil {
		return err
	} else {
		wm.GroupIDsRaw = string(data)
	}
	if data, err := json.Marshal(wm.Tags); err != nil {
		return err
	} else {
		wm.TagsRaw = string(data)
	}
	if data, err := json.Marshal(wm.FailTriggerTasks); err != nil {
		return err
	} else {
		wm.FailTriggerTasksRaw = string(data)
	}
	if data, err := json.Marshal(wm.RecoverTriggerTasks); err != nil {
		return err
	} else {
		wm.RecoverTriggerTasksRaw = string(data)
	}
	return nil
}

func (wm *WebMonitor) AfterFind(tx *gorm.DB) error {
	wm.Headers = make(map[string]string)
	if wm.HeadersRaw != "" {
		if err := json.Unmarshal([]byte(wm.HeadersRaw), &wm.Headers); err != nil {
			log.Println("NEZHA>> WebMonitor.AfterFind:", err)
		}
	}
	wm.Servers = make([]uint64, 0)
	if wm.ServersRaw != "" {
		json.Unmarshal([]byte(wm.ServersRaw), &wm.Servers)
	}
	wm.GroupIDs = make([]uint64, 0)
	if wm.GroupIDsRaw != "" {
		json.Unmarshal([]byte(wm.GroupIDsRaw), &wm.GroupIDs)
	}
	wm.Tags = make([]string, 0)
	if wm.TagsRaw != "" {
		json.Unmarshal([]byte(wm.TagsRaw), &wm.Tags)
	}
	wm.FailTriggerTasks = make([]uint64, 0)
	if wm.FailTriggerTasksRaw != "" {
		json.Unmarshal([]byte(wm.FailTriggerTasksRaw), &wm.FailTriggerTasks)
	}
	wm.RecoverTriggerTasks = make([]uint64, 0)
	if wm.RecoverTriggerTasksRaw != "" {
		json.Unmarshal([]byte(wm.RecoverTriggerTasksRaw), &wm.RecoverTriggerTasks)
	}
	return nil
}

func (tm *TCPMonitor) BeforeSave(tx *gorm.DB) error {
	if data, err := json.Marshal(tm.Servers); err != nil {
		return err
	} else {
		tm.ServersRaw = string(data)
	}
	if data, err := json.Marshal(tm.GroupIDs); err != nil {
		return err
	} else {
		tm.GroupIDsRaw = string(data)
	}
	if data, err := json.Marshal(tm.Tags); err != nil {
		return err
	} else {
		tm.TagsRaw = string(data)
	}
	if data, err := json.Marshal(tm.FailTriggerTasks); err != nil {
		return err
	} else {
		tm.FailTriggerTasksRaw = string(data)
	}
	if data, err := json.Marshal(tm.RecoverTriggerTasks); err != nil {
		return err
	} else {
		tm.RecoverTriggerTasksRaw = string(data)
	}
	return nil
}

func (tm *TCPMonitor) AfterFind(tx *gorm.DB) error {
	tm.Servers = make([]uint64, 0)
	if tm.ServersRaw != "" {
		json.Unmarshal([]byte(tm.ServersRaw), &tm.Servers)
	}
	tm.GroupIDs = make([]uint64, 0)
	if tm.GroupIDsRaw != "" {
		json.Unmarshal([]byte(tm.GroupIDsRaw), &tm.GroupIDs)
	}
	tm.Tags = make([]string, 0)
	if tm.TagsRaw != "" {
		json.Unmarshal([]byte(tm.TagsRaw), &tm.Tags)
	}
	tm.FailTriggerTasks = make([]uint64, 0)
	if tm.FailTriggerTasksRaw != "" {
		json.Unmarshal([]byte(tm.FailTriggerTasksRaw), &tm.FailTriggerTasks)
	}
	tm.RecoverTriggerTasks = make([]uint64, 0)
	if tm.RecoverTriggerTasksRaw != "" {
		json.Unmarshal([]byte(tm.RecoverTriggerTasksRaw), &tm.RecoverTriggerTasks)
	}
	return nil
}

// CronSpec 返回探测间隔对应的cron表达式
func (wm *WebMonitor) CronSpec() string {
	if wm.Interval == 0 {
		wm.Interval = 60
	}
	return fmt.Sprintf("@every %ds", wm.Interval)
}

func (tm *TCPMonitor) CronSpec() string {
	if tm.Interval == 0 {
		tm.Interval = 60
	}
	return fmt.Sprintf("@every %ds", tm.Interval)
}

// HasPermission 权限检查
func (wm *WebMonitor) HasPermission(ctx *gin.Context) bool {
	return wm.Common.HasPermission(ctx)
}

func (tm *TCPMonitor) HasPermission(ctx *gin.Context) bool {
	return tm.Common.HasPermission(ctx)
}
