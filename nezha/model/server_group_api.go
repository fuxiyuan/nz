package model

type ServerGroupForm struct {
	Name      string   `json:"name" minLength:"1"`
	Servers   []uint64 `json:"servers"`
	Type      string   `json:"type"` // server / web / tcp
	Category1 string   `json:"category1"`
	Category2 string   `json:"category2"`
}

type ServerGroupResponseItem struct {
	Group   ServerGroup `json:"group"`
	Servers []uint64    `json:"servers"`
}
