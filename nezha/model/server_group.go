package model

type ServerGroup struct {
	Common

	Name      string `json:"name"`
	Type      string `gorm:"default:server;type:varchar(16);index" json:"type"` // server / web / tcp
	Category1 string `gorm:"type:varchar(64)" json:"category1"`                 // TCP=区域, Web=业务
	Category2 string `gorm:"type:varchar(64)" json:"category2"`                 // TCP=设备类型, Web=功能
}
