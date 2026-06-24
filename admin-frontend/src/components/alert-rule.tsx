import { createAlertRule, updateAlertRule } from "@/api/alert-rule"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { IconButton } from "@/components/xui/icon-button"
import { MultiSelect } from "@/components/xui/multi-select"
import { useNotification } from "@/hooks/useNotfication"
import { useServer } from "@/hooks/useServer"
import { conv } from "@/lib/utils"
import { ModelAlertRule } from "@/types"
import { triggerModes } from "@/types"
import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useState } from "react"
import { useForm, useWatch } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { KeyedMutator } from "swr"
import useSWR from "swr"
import { z } from "zod"

import { swrFetcher } from "@/api/api"
import { Combobox } from "./ui/combobox"
import { Textarea } from "./ui/textarea"

interface AlertRuleCardProps {
    data?: ModelAlertRule
    mutate: KeyedMutator<ModelAlertRule[]>
}

const cycleUnitSchema = z.enum(["hour", "day", "week", "month", "year"])

const ruleSchema = z.object({
    type: z.string(),
    min: z.number().optional(),
    max: z.number().optional(),
    cycle_start: z.string().optional(),
    cycle_interval: z.number().optional(),
    cycle_unit: cycleUnitSchema.optional(),
    duration: z.number().optional(),
    cover: z.number().int().min(0),
    ignore: z.record(z.string(), z.boolean()).optional(),
    next_transfer_at: z.record(z.string(), z.string()).optional(),
    last_cycle_status: z.boolean().optional(),
})

const alertRuleFormSchema = z.object({
    name: z.string().min(1),
    rules_raw: z.string().refine(
        (val) => {
            try {
                JSON.parse(val)
                return true
            } catch {
                return false
            }
        },
        {
            message: "Invalid JSON string",
        },
    ),
    rules: z.array(ruleSchema),
    fail_trigger_tasks: z.array(z.number()),
    fail_trigger_tasks_raw: z.string(),
    recover_trigger_tasks: z.array(z.number()),
    recover_trigger_tasks_raw: z.string(),
    notification_group_id: z.coerce.number().int(),
    trigger_mode: z.coerce.number().int().min(0),
    notification_mute_base_minutes: z.coerce.number().int().min(0),
    enable: z.boolean().optional(),
})

export const AlertRuleCard: React.FC<AlertRuleCardProps> = ({ data, mutate }) => {
    const { t } = useTranslation()

    // 监控服务数据
    const { servers } = useServer()
    const { data: webMonitors } = useSWR<import("@/api/monitor").WebMonitor[]>("/api/v1/web-monitor", swrFetcher)
    const { data: tcpMonitors } = useSWR<import("@/api/monitor").TCPMonitor[]>("/api/v1/tcp-monitor", swrFetcher)

    // 告警规则类型中文标签（含英文标识）
    const ruleTypeLabelMap: Record<string, string> = {
        cpu: t("AlertRules.CPUType"),
        gpu: t("AlertRules.GPUType"),
        memory: t("AlertRules.MemoryType"),
        swap: t("AlertRules.SwapType"),
        disk: t("AlertRules.DiskType"),
        net_in_speed: t("AlertRules.NetInSpeedType"),
        net_out_speed: t("AlertRules.NetOutSpeedType"),
        net_all_speed: t("AlertRules.NetAllSpeedType"),
        transfer_in: t("AlertRules.TransferInType"),
        transfer_out: t("AlertRules.TransferOutType"),
        transfer_all: t("AlertRules.TransferAllType"),
        offline: t("AlertRules.OfflineType"),
        load1: t("AlertRules.Load1Type"),
        load5: t("AlertRules.Load5Type"),
        load15: t("AlertRules.Load15Type"),
        process_count: t("AlertRules.ProcessCountType"),
        tcp_conn_count: t("AlertRules.TCPConnCountType"),
        udp_conn_count: t("AlertRules.UDPConnCountType"),
        temperature_max: t("AlertRules.TemperatureMaxType"),
        transfer_in_cycle: t("AlertRules.TransferInCycleType"),
        transfer_out_cycle: t("AlertRules.TransferOutCycleType"),
        transfer_all_cycle: t("AlertRules.TransferAllCycleType"),
        web_monitor: t("AlertRules.WebMonitorType"),
        tcp_monitor: t("AlertRules.TCPMonitorType"),
    }

    // 根据规则类型生成 MultiSelect 选项
    const getMonitorSelectOptions = (ruleType: string) => {
        if (ruleType === "web_monitor") {
            return (webMonitors || []).map((m) => ({
                value: `${m.id}`,
                label: m.name,
            }))
        }
        if (ruleType === "tcp_monitor") {
            return (tcpMonitors || []).map((m) => ({
                value: `${m.id}`,
                label: m.name,
            }))
        }
        // 服务器类规则：使用服务器列表
        return (servers || []).map((s) => ({
            value: `${s.id}`,
            label: s.name,
        }))
    }

    type AlertRuleEntry = z.output<typeof ruleSchema>
    type AlertRuleFormInput = z.input<typeof alertRuleFormSchema>
    type AlertRuleFormData = z.output<typeof alertRuleFormSchema>

    const form = useForm<AlertRuleFormInput, unknown, AlertRuleFormData>({
        resolver: zodResolver(alertRuleFormSchema),
        defaultValues: data
            ? {
                ...data,
                rules_raw: JSON.stringify(data.rules),
                fail_trigger_tasks_raw: conv.arrToStr(data.fail_trigger_tasks),
                recover_trigger_tasks_raw: conv.arrToStr(data.recover_trigger_tasks),
            }
            : {
                name: "",
                rules_raw: "",
                rules: [],
                fail_trigger_tasks: [],
                fail_trigger_tasks_raw: "",
                recover_trigger_tasks: [],
                recover_trigger_tasks_raw: "",
                    notification_group_id: 0,
                    trigger_mode: 0,
                    notification_mute_base_minutes: 0,
                },
        resetOptions: {
            keepDefaultValues: false,
        },
    })

    const [open, setOpen] = useState(false)

    // 结构化规则编辑状态：从已有数据或 rules_raw 初始化
    const initialRules = (() => {
        try {
            if (data?.rules) return data.rules
            const raw = form.getValues("rules_raw")
            if (!raw) return []
            const parsed: unknown = JSON.parse(raw)
            return z.array(ruleSchema).parse(parsed)
        } catch {
            return []
        }
    })()
    const [rulesUI, setRulesUI] = useState<AlertRuleEntry[]>(initialRules)

    // 同步到 rules_raw（提交仍走 JSON 字符串）
    useEffect(() => {
        try {
            form.setValue("rules_raw", JSON.stringify(rulesUI), { shouldDirty: true })
        } catch {
            // ignore
        }
    }, [form, rulesUI])

    const rulesRaw = useWatch({ control: form.control, name: "rules_raw" })

    const onSubmit = async (values: AlertRuleFormData) => {
        values.rules = z.array(ruleSchema).parse(JSON.parse(values.rules_raw))
        values.fail_trigger_tasks = conv.strToArr(values.fail_trigger_tasks_raw).map(Number)
        values.recover_trigger_tasks = conv.strToArr(values.recover_trigger_tasks_raw).map(Number)
        const requiredFields = { ...values }
        delete (requiredFields as Record<string, unknown>).rules_raw
        try {
            if (data?.id) {
                await updateAlertRule(data.id, requiredFields)
            } else {
                await createAlertRule(requiredFields)
            }
        } catch (e) {
            console.error(e)
            toast(t("Error"), {
                description: t("Results.UnExpectedError"),
            })
            return
        }
        setOpen(false)
        await mutate()
        form.reset()
    }

    const { notifierGroup } = useNotification()
    const ngroupList = notifierGroup?.map((ng) => ({
        value: `${ng.group.id}`,
        label: ng.group.name,
    })) || [{ value: "", label: "" }]

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                {data ? <IconButton variant="outline" icon="edit" /> : <IconButton icon="plus" />}
            </DialogTrigger>
            <DialogContent className="sm:max-w-xl">
                <ScrollArea className="max-h-[calc(100dvh-5rem)] p-3">
                    <div className="items-center mx-1">
                        <DialogHeader>
                            <DialogTitle>
                                {data ? t("EditAlertRule") : t("CreateAlertRule")}
                            </DialogTitle>
                            <DialogDescription />
                        </DialogHeader>
                        <Form {...form}>
                            <form
                                onSubmit={form.handleSubmit(onSubmit)}
                                className="space-y-2 my-2"
                            >
                                <FormField
                                    control={form.control}
                                    name="name"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("Name")}</FormLabel>
                                            <FormControl>
                                                <Input {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                {/* 结构化规则编辑器 */}
                                <FormItem>
                                    <FormLabel>{t("Rules")}</FormLabel>
                                    <div className="space-y-3">
                                        {rulesUI.map((r, idx) => {
                                            const isCycle =
                                                typeof r.type === "string" &&
                                                r.type.endsWith("_cycle")
                                            const isOffline = r.type === "offline"
                                            return (
                                                <div
                                                    key={idx}
                                                    className="rounded-md border p-3 space-y-2"
                                                >
                                                    {/* 类型选择 */}
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                        <div>
                                                            <Label className="text-sm">
                                                                {t("Type")}
                                                            </Label>
                                                            <Select
                                                                onValueChange={(val) => {
                                                                    const next = [...rulesUI]
                                                                    const oldIsMonitor = next[idx].type === "web_monitor" || next[idx].type === "tcp_monitor"
                                                                    const newIsMonitor = val === "web_monitor" || val === "tcp_monitor"
                                                                    next[idx] = {
                                                                        ...next[idx],
                                                                        type: val,
                                                                    }
                                                                    // 切换类型时，若不是周期型，清理周期字段
                                                                    if (!val.endsWith("_cycle")) {
                                                                        delete next[idx].cycle_start
                                                                        delete next[idx]
                                                                            .cycle_interval
                                                                        delete next[idx].cycle_unit
                                                                    }
                                                                    // 服务器类型 ↔ 监控类型切换时，重置 ignore（ID 体系不同）
                                                                    if (oldIsMonitor !== newIsMonitor) {
                                                                        next[idx].ignore = {}
                                                                    }
                                                                    setRulesUI(next)
                                                                }}
                                                                defaultValue={r.type || ""}
                                                            >
                                                                <SelectTrigger>
                                                                    <SelectValue
                                                                        placeholder={t("Select")}
                                                                    />
                                                                </SelectTrigger>
                                                                <SelectContent>
                                                                    {/* 资源类 */}
                                                                    <SelectItem value="cpu">
                                                                        {ruleTypeLabelMap["cpu"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="gpu">
                                                                        {ruleTypeLabelMap["gpu"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="memory">
                                                                        {ruleTypeLabelMap["memory"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="swap">
                                                                        {ruleTypeLabelMap["swap"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="disk">
                                                                        {ruleTypeLabelMap["disk"]}
                                                                    </SelectItem>
                                                                    {/* 网络类 */}
                                                                    <SelectItem value="net_in_speed">
                                                                        {ruleTypeLabelMap["net_in_speed"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="net_out_speed">
                                                                        {ruleTypeLabelMap["net_out_speed"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="net_all_speed">
                                                                        {ruleTypeLabelMap["net_all_speed"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="transfer_in">
                                                                        {ruleTypeLabelMap["transfer_in"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="transfer_out">
                                                                        {ruleTypeLabelMap["transfer_out"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="transfer_all">
                                                                        {ruleTypeLabelMap["transfer_all"]}
                                                                    </SelectItem>
                                                                    {/* 系统类 */}
                                                                    <SelectItem value="offline">
                                                                        {ruleTypeLabelMap["offline"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="load1">
                                                                        {ruleTypeLabelMap["load1"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="load5">
                                                                        {ruleTypeLabelMap["load5"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="load15">
                                                                        {ruleTypeLabelMap["load15"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="process_count">
                                                                        {ruleTypeLabelMap["process_count"]}
                                                                    </SelectItem>
                                                                    {/* 连接数 */}
                                                                    <SelectItem value="tcp_conn_count">
                                                                        {ruleTypeLabelMap["tcp_conn_count"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="udp_conn_count">
                                                                        {ruleTypeLabelMap["udp_conn_count"]}
                                                                    </SelectItem>
                                                                    {/* 温度 */}
                                                                    <SelectItem value="temperature_max">
                                                                        {ruleTypeLabelMap["temperature_max"]}
                                                                    </SelectItem>
                                                                    {/* 特殊：周期流量 */}
                                                                    <SelectItem value="transfer_in_cycle">
                                                                        {ruleTypeLabelMap["transfer_in_cycle"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="transfer_out_cycle">
                                                                        {ruleTypeLabelMap["transfer_out_cycle"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="transfer_all_cycle">
                                                                        {ruleTypeLabelMap["transfer_all_cycle"]}
                                                                    </SelectItem>
                                                                    {/* 监控类 */}
                                                                    <SelectItem value="web_monitor">
                                                                        {ruleTypeLabelMap["web_monitor"]}
                                                                    </SelectItem>
                                                                    <SelectItem value="tcp_monitor">
                                                                        {ruleTypeLabelMap["tcp_monitor"]}
                                                                    </SelectItem>
                                                                </SelectContent>
                                                            </Select>
                                                        </div>
                                                        <div>
                                                            <Label className="text-sm">
                                                                {t("AlertRules.Duration")}
                                                            </Label>
                                                            <Input
                                                                type="number"
                                                                value={r.duration ?? ""}
                                                                onChange={(e) => {
                                                                    const next = [...rulesUI]
                                                                    next[idx] = {
                                                                        ...next[idx],
                                                                        duration: e.target.value
                                                                            ? Number(e.target.value)
                                                                            : undefined,
                                                                    }
                                                                    setRulesUI(next)
                                                                }}
                                                                placeholder="10"
                                                            />
                                                        </div>
                                                    </div>

                                                    {/* 阈值：offline 不需要 min/max */}
                                                    {!isOffline && (
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                            <div>
                                                                <Label className="text-sm">
                                                                    {t("AlertRules.Min")}
                                                                </Label>
                                                                <Input
                                                                    type="number"
                                                                    value={r.min ?? ""}
                                                                    onChange={(e) => {
                                                                        const next = [...rulesUI]
                                                                        next[idx] = {
                                                                            ...next[idx],
                                                                            min: e.target.value
                                                                                ? Number(
                                                                                    e.target
                                                                                        .value,
                                                                                )
                                                                                : undefined,
                                                                        }
                                                                        setRulesUI(next)
                                                                    }}
                                                                    placeholder="0"
                                                                />
                                                            </div>
                                                            <div>
                                                                <Label className="text-sm">
                                                                    {t("AlertRules.Max")}
                                                                </Label>
                                                                <Input
                                                                    type="number"
                                                                    value={r.max ?? ""}
                                                                    onChange={(e) => {
                                                                        const next = [...rulesUI]
                                                                        next[idx] = {
                                                                            ...next[idx],
                                                                            max: e.target.value
                                                                                ? Number(
                                                                                    e.target
                                                                                        .value,
                                                                                )
                                                                                : undefined,
                                                                        }
                                                                        setRulesUI(next)
                                                                    }}
                                                                    placeholder="100"
                                                                />
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* 覆盖范围（单选） */}
                                                    <div className="space-y-2">
                                                        <Label className="text-sm">
                                                            {t("AlertRules.CoverLabel")}
                                                        </Label>
                                                        <RadioGroup
                                                            value={(r.cover ?? 0).toString()}
                                                            onValueChange={(val) => {
                                                                const next = [...rulesUI]
                                                                next[idx] = {
                                                                    ...next[idx],
                                                                    cover: Number(val),
                                                                    ignore: Number(val) === 0 ? {} : (next[idx].ignore || {}),
                                                                }
                                                                setRulesUI(next)
                                                            }}
                                                        >
                                                            <RadioGroupItem value="0">
                                                                {t("AlertRules.CoverAll")}
                                                            </RadioGroupItem>
                                                            <RadioGroupItem value="1">
                                                                {t("AlertRules.CoverSpecific")}
                                                            </RadioGroupItem>
                                                        </RadioGroup>
                                                    </div>

                                                    {/* 监控指定：勾选指定监控对象 */}
                                                    {r.cover === 1 && (
                                                        <div>
                                                            <Label className="text-sm">
                                                                {t("AlertRules.SelectSpecific")}
                                                            </Label>
                                                            <MultiSelect
                                                                options={getMonitorSelectOptions(r.type)}
                                                                defaultValue={(() => {
                                                                    const ids: string[] = []
                                                                    if (r.ignore) {
                                                                        for (const [k, v] of Object.entries(r.ignore)) {
                                                                            if (v) ids.push(k)
                                                                        }
                                                                    }
                                                                    return ids
                                                                })()}
                                                                onValueChange={(values) => {
                                                                    const next = [...rulesUI]
                                                                    const newIgnore: Record<string, boolean> = {}
                                                                    values.forEach((v) => {
                                                                        newIgnore[v] = true
                                                                    })
                                                                    next[idx] = {
                                                                        ...next[idx],
                                                                        ignore: newIgnore,
                                                                    }
                                                                    setRulesUI(next)
                                                                }}
                                                            />
                                                        </div>
                                                    )}

                                                    {/* 周期型字段 */}
                                                    {isCycle && (
                                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                                            <div className="sm:col-span-2">
                                                                <Label className="text-sm">
                                                                    {t("AlertRules.CycleStart")}
                                                                </Label>
                                                                <Input
                                                                    value={r.cycle_start ?? ""}
                                                                    onChange={(e) => {
                                                                        const next = [...rulesUI]
                                                                        next[idx] = {
                                                                            ...next[idx],
                                                                            cycle_start:
                                                                                e.target.value ||
                                                                                undefined,
                                                                        }
                                                                        setRulesUI(next)
                                                                    }}
                                                                    placeholder="2022-01-01T00:00:00+08:00"
                                                                />
                                                            </div>
                                                            <div>
                                                                <Label className="text-sm">
                                                                    {t("AlertRules.CycleInterval")}
                                                                </Label>
                                                                <Input
                                                                    type="number"
                                                                    value={r.cycle_interval ?? ""}
                                                                    onChange={(e) => {
                                                                        const next = [...rulesUI]
                                                                        next[idx] = {
                                                                            ...next[idx],
                                                                            cycle_interval: e.target
                                                                                .value
                                                                                ? Number(
                                                                                    e.target
                                                                                        .value,
                                                                                )
                                                                                : undefined,
                                                                        }
                                                                        setRulesUI(next)
                                                                    }}
                                                                    placeholder="1"
                                                                />
                                                            </div>
                                                            <div>
                                                                <Label className="text-sm">
                                                                    {t("AlertRules.CycleUnit")}
                                                                </Label>
                                                                <Select
                                                                    onValueChange={(val) => {
                                                                        const next = [...rulesUI]
                                                                        next[idx] = {
                                                                            ...next[idx],
                                                                            cycle_unit:
                                                                                cycleUnitSchema.parse(
                                                                                    val,
                                                                                ),
                                                                        }
                                                                        setRulesUI(next)
                                                                    }}
                                                                    defaultValue={
                                                                        r.cycle_unit || "month"
                                                                    }
                                                                >
                                                                    <SelectTrigger>
                                                                        <SelectValue />
                                                                    </SelectTrigger>
                                                                    <SelectContent>
                                                                        <SelectItem value="hour">
                                                                            {t("AlertRules.Hour")}
                                                                        </SelectItem>
                                                                        <SelectItem value="day">
                                                                            {t("AlertRules.Day")}
                                                                        </SelectItem>
                                                                        <SelectItem value="week">
                                                                            {t("AlertRules.Week")}
                                                                        </SelectItem>
                                                                        <SelectItem value="month">
                                                                            {t("AlertRules.Month")}
                                                                        </SelectItem>
                                                                        <SelectItem value="year">
                                                                            {t("AlertRules.Year")}
                                                                        </SelectItem>
                                                                    </SelectContent>
                                                                </Select>
                                                            </div>
                                                        </div>
                                                    )}

                                                    <div className="flex justify-between">
                                                        <Button
                                                            type="button"
                                                            variant="secondary"
                                                            onClick={() => {
                                                                const next = [...rulesUI]
                                                                next.splice(idx, 1)
                                                                setRulesUI(next)
                                                            }}
                                                        >
                                                            {t("Delete")}
                                                        </Button>
                                                        {/* 占位以对齐 */}
                                                        <span />
                                                    </div>
                                                </div>
                                            )
                                        })}
                                        <div className="flex items-center gap-2">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                onClick={() => {
                                                    setRulesUI([
                                                        ...rulesUI,
                                                        { type: "", cover: 0, duration: 10 },
                                                    ])
                                                }}
                                            >
                                                {t("Add")}
                                            </Button>
                                        </div>
                                    </div>

                                    {/* 高级：直接编辑 JSON（与结构化编辑器同步） */}
                                    <FormLabel className="mt-3">{t("AdvancedJSON")}</FormLabel>
                                    <FormControl>
                                        <Textarea
                                            className="resize-y"
                                            value={rulesRaw}
                                            onChange={(e) => {
                                                // 同步到结构化编辑器
                                                form.setValue("rules_raw", e.target.value, {
                                                    shouldDirty: true,
                                                })
                                                try {
                                                    const arr = JSON.parse(e.target.value)
                                                    if (Array.isArray(arr)) setRulesUI(arr)
                                                } catch {
                                                    // ignore invalid
                                                }
                                            }}
                                        />
                                    </FormControl>
                                </FormItem>
                                <FormField
                                    control={form.control}
                                    name="notification_group_id"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("NotifierGroup")}</FormLabel>
                                            <FormControl>
                                                <Combobox
                                                    placeholder={t("Search")}
                                                    options={ngroupList}
                                                    onValueChange={field.onChange}
                                                    defaultValue={String(field.value ?? "")}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="trigger_mode"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("TriggerMode")}</FormLabel>
                                            <Select
                                                onValueChange={field.onChange}
                                                defaultValue={`${field.value}`}
                                            >
                                                <FormControl>
                                                    <SelectTrigger>
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    {Object.entries(triggerModes).map(([k, v]) => (
                                                        <SelectItem key={k} value={k}>
                                                            {v}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="notification_mute_base_minutes"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("AlertRules.BackoffBase")}</FormLabel>
                                            <FormControl>
                                                <Input
                                                    type="number"
                                                    min={0}
                                                    placeholder="15"
                                                    value={field.value as number}
                                                    onChange={(e) => field.onChange(Number(e.target.value) || 0)}
                                                    onBlur={field.onBlur}
                                                    disabled={field.disabled}
                                                    name={field.name}
                                                    ref={field.ref}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="fail_trigger_tasks_raw"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>
                                                {t("TasksToTriggerOnAlert") +
                                                    t("SeparateWithComma")}
                                            </FormLabel>
                                            <FormControl>
                                                <Input placeholder="1,2,3" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="recover_trigger_tasks_raw"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>
                                                {t("TasksToTriggerAfterRecovery") +
                                                    t("SeparateWithComma")}
                                            </FormLabel>
                                            <FormControl>
                                                <Input placeholder="1,2,3" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="enable"
                                    render={({ field }) => (
                                        <FormItem className="flex items-center space-x-2">
                                            <FormControl>
                                                <div className="flex items-center gap-2">
                                                    <Checkbox
                                                        checked={field.value}
                                                        onCheckedChange={field.onChange}
                                                    />
                                                    <Label className="text-sm">{t("Enable")}</Label>
                                                </div>
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <DialogFooter className="justify-end">
                                    <DialogClose asChild>
                                        <Button type="button" className="my-2" variant="secondary">
                                            {t("Close")}
                                        </Button>
                                    </DialogClose>
                                    <Button type="submit" className="my-2">
                                        {t("Confirm")}
                                    </Button>
                                </DialogFooter>
                            </form>
                        </Form>
                    </div>
                </ScrollArea>
            </DialogContent>
        </Dialog>
    )
}
