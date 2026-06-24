package controller

import (
	"slices"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jinzhu/copier"

	"github.com/nezhahq/nezha/model"
	"github.com/nezhahq/nezha/service/singleton"
)

// List Alert rules
// @Summary List Alert rules
// @Security BearerAuth
// @Schemes
// @Description List Alert rules
// @Tags auth required
// @Param id query uint false "Resource ID"
// @Produce json
// @Success 200 {object} model.CommonResponse[[]model.AlertRule]
// @Router /alert-rule [get]
func listAlertRule(c *gin.Context) ([]*model.AlertRule, error) {
	singleton.AlertsLock.RLock()
	defer singleton.AlertsLock.RUnlock()

	var ar []*model.AlertRule
	if err := copier.Copy(&ar, &singleton.Alerts); err != nil {
		return nil, err
	}
	return ar, nil
}

// Add Alert Rule
// @Summary Add Alert Rule
// @Security BearerAuth
// @Schemes
// @Description Add Alert Rule
// @Tags auth required
// @Accept json
// @param request body model.AlertRuleForm true "AlertRuleForm"
// @Produce json
// @Success 200 {object} model.CommonResponse[uint64]
// @Router /alert-rule [post]
func createAlertRule(c *gin.Context) (uint64, error) {
	var arf model.AlertRuleForm
	var r model.AlertRule

	if err := c.ShouldBindJSON(&arf); err != nil {
		return 0, err
	}

	uid := getUid(c)

	r.UserID = uid
	r.Name = arf.Name
	r.Rules = arf.Rules
	r.FailTriggerTasks = arf.FailTriggerTasks
	r.RecoverTriggerTasks = arf.RecoverTriggerTasks
	r.NotificationGroupID = arf.NotificationGroupID
	enable := arf.Enable
	r.TriggerMode = arf.TriggerMode
	r.NotificationMuteBaseMinutes = arf.NotificationMuteBaseMinutes
	r.Enable = &enable

	if err := validateRule(c, &r); err != nil {
		return 0, err
	}

	if err := singleton.DB.Create(&r).Error; err != nil {
		return 0, newGormError("%v", err)
	}

	syncMonitorNotificationGroups(&r)

	singleton.OnRefreshOrAddAlert(&r)
	return r.ID, nil
}

// Update Alert Rule
// @Summary Update Alert Rule
// @Security BearerAuth
// @Schemes
// @Description Update Alert Rule
// @Tags auth required
// @Accept json
// @param id path uint true "Alert ID"
// @param request body model.AlertRuleForm true "AlertRuleForm"
// @Produce json
// @Success 200 {object} model.CommonResponse[any]
// @Router /alert-rule/{id} [patch]
func updateAlertRule(c *gin.Context) (any, error) {
	idStr := c.Param("id")
	id, err := strconv.ParseUint(idStr, 10, 64)
	if err != nil {
		return nil, err
	}

	var arf model.AlertRuleForm
	if err := c.ShouldBindJSON(&arf); err != nil {
		return 0, err
	}

	var r model.AlertRule
	if err := singleton.DB.First(&r, id).Error; err != nil {
		return nil, singleton.Localizer.ErrorT("alert id %d does not exist", id)
	}

	if !r.HasPermission(c) {
		return nil, singleton.Localizer.ErrorT("permission denied")
	}

	r.Name = arf.Name
	r.Rules = arf.Rules
	r.FailTriggerTasks = arf.FailTriggerTasks
	r.RecoverTriggerTasks = arf.RecoverTriggerTasks
	r.NotificationGroupID = arf.NotificationGroupID
	enable := arf.Enable
	r.TriggerMode = arf.TriggerMode
	r.NotificationMuteBaseMinutes = arf.NotificationMuteBaseMinutes
	r.Enable = &enable

	if err := validateRule(c, &r); err != nil {
		return 0, err
	}

	if err := singleton.DB.Save(&r).Error; err != nil {
		return 0, newGormError("%v", err)
	}

	syncMonitorNotificationGroups(&r)

	singleton.OnRefreshOrAddAlert(&r)
	return r.ID, nil
}

// Batch delete Alert rules
// @Summary Batch delete Alert rules
// @Security BearerAuth
// @Schemes
// @Description Batch delete Alert rules
// @Tags auth required
// @Accept json
// @param request body []uint64 true "id list"
// @Produce json
// @Success 200 {object} model.CommonResponse[any]
// @Router /batch-delete/alert-rule [post]
func batchDeleteAlertRule(c *gin.Context) (any, error) {
	var ar []uint64
	if err := c.ShouldBindJSON(&ar); err != nil {
		return nil, err
	}

	var ars []model.AlertRule
	if err := singleton.DB.Where("id in (?)", ar).Find(&ars).Error; err != nil {
		return nil, err
	}

	for _, a := range ars {
		if !a.HasPermission(c) {
			return nil, singleton.Localizer.ErrorT("permission denied")
		}
	}

	if err := singleton.DB.Unscoped().Delete(&model.AlertRule{}, "id in (?)", ar).Error; err != nil {
		return nil, newGormError("%v", err)
	}

	singleton.OnDeleteAlert(ar)
	return nil, nil
}

// syncMonitorNotificationGroups 将报警规则的通知组ID同步到其覆盖的Web/TCP监控
func syncMonitorNotificationGroups(r *model.AlertRule) {
	ngid := r.NotificationGroupID
	if ngid == 0 {
		return // 通知组为0表示不发送通知，不需要同步
	}

	for _, rule := range r.Rules {
		switch rule.Type {
		case "web_monitor":
			if rule.Cover == model.RuleCoverAll {
				// 覆盖全部：更新所有 WebMonitor
				singleton.DB.Model(&model.WebMonitor{}).
					Where("1 = 1").
					Update("notification_group_id", ngid)
			} else if rule.Cover == model.RuleCoverIgnoreAll && len(rule.Ignore) > 0 {
				// 覆盖指定：仅更新选中的 WebMonitor
				ids := make([]uint64, 0, len(rule.Ignore))
				for id := range rule.Ignore {
					ids = append(ids, id)
				}
				singleton.DB.Model(&model.WebMonitor{}).
					Where("id IN ?", ids).
					Update("notification_group_id", ngid)
			}
		case "tcp_monitor":
			if rule.Cover == model.RuleCoverAll {
				// 覆盖全部：更新所有 TCPMonitor
				singleton.DB.Model(&model.TCPMonitor{}).
					Where("1 = 1").
					Update("notification_group_id", ngid)
			} else if rule.Cover == model.RuleCoverIgnoreAll && len(rule.Ignore) > 0 {
				// 覆盖指定：仅更新选中的 TCPMonitor
				ids := make([]uint64, 0, len(rule.Ignore))
				for id := range rule.Ignore {
					ids = append(ids, id)
				}
				singleton.DB.Model(&model.TCPMonitor{}).
					Where("id IN ?", ids).
					Update("notification_group_id", ngid)
			}
		}
	}
}

func validateRule(c *gin.Context, r *model.AlertRule) error {
	if !r.HasPermission(c) {
		return singleton.Localizer.ErrorT("permission denied")
	}
	if len(r.Rules) > 0 {
		for _, rule := range r.Rules {
			switch rule.Cover {
			case model.RuleCoverAll, model.RuleCoverIgnoreAll:
			default:
				return singleton.Localizer.ErrorT("permission denied")
			}

			if !rule.IsTransferDurationRule() {
				if rule.Duration < 3 {
					return singleton.Localizer.ErrorT("duration need to be at least 3")
				}
			} else {
				if rule.CycleInterval < 1 {
					return singleton.Localizer.ErrorT("cycle_interval need to be at least 1")
				}
				if rule.CycleStart == nil {
					return singleton.Localizer.ErrorT("cycle_start is not set")
				}
				if rule.CycleStart.After(time.Now()) {
					return singleton.Localizer.ErrorT("cycle_start is a future value")
				}
			}
		}
	} else {
		return singleton.Localizer.ErrorT("need to configure at least a single rule")
	}

	if !singleton.CronShared.CheckPermission(c, slices.Values(r.FailTriggerTasks)) {
		return singleton.Localizer.ErrorT("permission denied")
	}
	if !singleton.CronShared.CheckPermission(c, slices.Values(r.RecoverTriggerTasks)) {
		return singleton.Localizer.ErrorT("permission denied")
	}
	if err := enforcePATTriggerTaskScope(c, r.FailTriggerTasks, r.RecoverTriggerTasks); err != nil {
		return err
	}

	if err := assertOwnsNotificationGroup(c, r.NotificationGroupID); err != nil {
		return err
	}

	return nil
}
