import { createTCPMonitor, updateTCPMonitor, TCPMonitor, TCPMonitorForm } from "@/api/monitor"
import { ModelCron, ModelNotificationGroupResponseItem, ModelServerGroupResponseItem } from "@/types"
import { Button } from "@/components/ui/button"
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
import { ScrollArea } from "@/components/ui/scroll-area"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { IconButton } from "@/components/xui/icon-button"
import { MultiSelect } from "@/components/xui/multi-select"
import { useServer } from "@/hooks/useServer"
import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { KeyedMutator } from "swr"
import useSWR from "swr"
import { z } from "zod"
import { swrFetcher } from "@/api/api"

interface TCPMonitorCardProps {
    data?: TCPMonitor
    mutate: KeyedMutator<TCPMonitor[]>
    trigger?: React.ReactNode
}

const tcpMonitorFormSchema = z.object({
    name: z.string().min(1),
    host: z.string().min(1),
    port: z.coerce.number().int().min(1, "Port is required"),
    enable_ping: z.boolean().default(false),
    interval: z.coerce.number().int().min(10),
    timeout: z.coerce.number().min(1),
    enabled: z.boolean(),
    servers: z.array(z.number()),
    group_ids: z.array(z.number()),
    tags: z.array(z.string()),
    notification_group_id: z.coerce.number().int(),
    enable_trigger_task: z.boolean().default(false),
    fail_trigger_tasks: z.array(z.number()),
    recover_trigger_tasks: z.array(z.number()),
})

export const TCPMonitorCard: React.FC<TCPMonitorCardProps> = ({ data, mutate, trigger }) => {
    const { t } = useTranslation()
    const { servers } = useServer()
    const { data: notifGroups } = useSWR<ModelNotificationGroupResponseItem[]>("/api/v1/notification-group", swrFetcher)
    const { data: cronTasks } = useSWR<ModelCron[]>("/api/v1/cron", swrFetcher)
    const { data: allGroups } = useSWR<ModelServerGroupResponseItem[]>("/api/v1/server-group", swrFetcher)
    const [open, setOpen] = useState(false)
    const [tagInput, setTagInput] = useState("")

    const isEdit = !!data

    // 按 category1 分类分组
    const regionGroups = (allGroups || []).filter(g => g.group.category1 === "region")
    const deviceTypeGroups = (allGroups || []).filter(g => g.group.category1 === "device_type")

    const form = useForm({
        resolver: zodResolver(tcpMonitorFormSchema) as any,
        defaultValues: data
            ? {
                ...data,
                tags: data.tags || [],
            }
            : {
                name: "",
                host: "",
                port: undefined as any,
                enable_ping: false,
                interval: 60,
                timeout: 10,
                enabled: true,
                servers: [],
                group_ids: [],
                tags: [],
                notification_group_id: 0,
                enable_trigger_task: false,
                fail_trigger_tasks: [],
                recover_trigger_tasks: [],
            },
    })

    // 同步表单中的 group_ids 与两个分类的选择
    const currentGroupIds = (form.watch("group_ids") || []) as number[]
    const selectedRegionIds = regionGroups.filter(g => currentGroupIds.includes(g.group.id)).map(g => g.group.id)
    const selectedDeviceTypeIds = deviceTypeGroups.filter(g => currentGroupIds.includes(g.group.id)).map(g => g.group.id)

    const updateGroupIds = (ids: number[]) => {
        form.setValue("group_ids", ids, { shouldDirty: true })
    }

    const onSubmit = async (values: z.infer<typeof tcpMonitorFormSchema>) => {
        try {
            const payload: TCPMonitorForm = {
                name: values.name,
                host: values.host,
                port: values.port,
                enable_ping: values.enable_ping,
                interval: values.interval,
                timeout: values.timeout,
                enabled: values.enabled,
                servers: values.servers,
                group_ids: values.group_ids,
                tags: values.tags,
                notification_group_id: values.notification_group_id,
                enable_trigger_task: values.enable_trigger_task,
                fail_trigger_tasks: values.fail_trigger_tasks || [],
                recover_trigger_tasks: values.recover_trigger_tasks || [],
            }

            if (isEdit && data) {
                await updateTCPMonitor(data.id, payload)
                toast(t("UpdatedSuccessfully"))
            } else {
                await createTCPMonitor(payload)
                toast(t("CreatedSuccessfully"))
            }

            setOpen(false)
            mutate()
            form.reset()
        } catch (e: any) {
            toast(t("Error"), { description: e.message })
        }
    }

    const serverOptions = Object.entries(servers || {}).map(([id, server]) => ({
        value: id,
        label: server.name,
    }))

    const regionGroupOptions = regionGroups.map((g) => ({
        value: `${g.group.id}`,
        label: g.group.name,
    }))

    const deviceTypeGroupOptions = deviceTypeGroups.map((g) => ({
        value: `${g.group.id}`,
        label: g.group.name,
    }))

    const notifGroupOptions = (notifGroups || []).map((ng) => ({
        value: `${ng.group.id}`,
        label: ng.group.name,
    }))

    const cronOptions = (cronTasks || []).map((c) => ({
        value: `${c.id}`,
        label: c.name,
    }))

    // 标签操作
    const addTag = () => {
        const v = tagInput.trim()
        if (!v) return
        const current = (form.getValues("tags") || []) as string[]
        if (!current.includes(v)) {
            form.setValue("tags", [...current, v], { shouldDirty: true })
        }
        setTagInput("")
    }

    const removeTag = (tag: string) => {
        const current = (form.getValues("tags") || []) as string[]
        form.setValue("tags", current.filter(t => t !== tag), { shouldDirty: true })
    }

    return (
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { form.reset(); setTagInput("") } }}>
            <DialogTrigger asChild>
                {trigger ? trigger : isEdit ? (
                    <span title={t("Edit")}>
                        <IconButton icon="edit" />
                    </span>
                ) : (
                    <Button variant="outline">{t("AddTCPMonitor")}</Button>
                )}
            </DialogTrigger>
            <DialogContent className="sm:max-w-[600px]">
                <DialogHeader>
                    <DialogTitle>
                        {isEdit ? t("EditTCPMonitor") : t("AddTCPMonitor")}
                    </DialogTitle>
                    <DialogDescription>
                        {isEdit ? t("ModifyTCPMonitorDesc") : t("CreateTCPMonitorDesc")}
                    </DialogDescription>
                </DialogHeader>
                <ScrollArea className="max-h-[70vh]">
                    <Form {...form}>
                        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 px-1">
                            <FormField
                                control={form.control}
                                name="name"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>{t("Name")}</FormLabel>
                                        <FormControl>
                                            <Input placeholder={t("MonitorNamePlaceholder")} {...field} />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                            <div className="grid grid-cols-2 gap-4">
                                <FormField
                                    control={form.control}
                                    name="host"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("Host")}</FormLabel>
                                            <FormControl>
                                                <Input placeholder="example.com" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="port"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("Port")}</FormLabel>
                                            <FormControl>
                                                <Input
                                                    type="number"
                                                    placeholder="443"
                                                    {...field}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>

                            <FormField
                                control={form.control}
                                name="enable_ping"
                                render={({ field }) => (
                                    <FormItem className="flex items-center justify-between rounded-lg border p-3">
                                        <div>
                                            <FormLabel>{t("ICMPPing")}</FormLabel>
                                        </div>
                                        <FormControl>
                                            <Switch
                                                checked={field.value}
                                                onCheckedChange={field.onChange}
                                            />
                                        </FormControl>
                                    </FormItem>
                                )}
                            />

                            <div className="grid grid-cols-2 gap-4">
                                <FormField
                                    control={form.control}
                                    name="interval"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("Interval")} (s)</FormLabel>
                                            <FormControl>
                                                <Input type="number" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="timeout"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("Timeout")} (s)</FormLabel>
                                            <FormControl>
                                                <Input type="number" step="0.1" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>

                            <FormField
                                control={form.control}
                                name="servers"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>{t("SpecificServers")}</FormLabel>
                                        <FormControl>
                                            <MultiSelect
                                                options={serverOptions}
                                                onValueChange={(e) => {
                                                    field.onChange(e.map(Number))
                                                }}
                                                defaultValue={field.value?.map(String)}
                                            />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            {/* 区域分组 */}
                            {regionGroups.length > 0 && (
                                <FormItem>
                                    <FormLabel>区域</FormLabel>
                                    <MultiSelect
                                        options={regionGroupOptions}
                                        onValueChange={(e) => {
                                            const regionIds = e.map(Number)
                                            const otherIds = (form.getValues("group_ids") || []).filter(
                                                (id: number) => !regionGroups.some(g => g.group.id === id)
                                            )
                                            updateGroupIds([...otherIds, ...regionIds])
                                        }}
                                        defaultValue={selectedRegionIds.map(String)}
                                    />
                                </FormItem>
                            )}

                            {/* 设备类型分组 */}
                            {deviceTypeGroups.length > 0 && (
                                <FormItem>
                                    <FormLabel>设备类型</FormLabel>
                                    <MultiSelect
                                        options={deviceTypeGroupOptions}
                                        onValueChange={(e) => {
                                            const dtIds = e.map(Number)
                                            const otherIds = (form.getValues("group_ids") || []).filter(
                                                (id: number) => !deviceTypeGroups.some(g => g.group.id === id)
                                            )
                                            updateGroupIds([...otherIds, ...dtIds])
                                        }}
                                        defaultValue={selectedDeviceTypeIds.map(String)}
                                    />
                                </FormItem>
                            )}

                            {/* 标签 */}
                            <FormItem>
                                <FormLabel>标签</FormLabel>
                                <div className="space-y-2">
                                    <div className="flex gap-2">
                                        <Input
                                            placeholder="输入标签后回车"
                                            value={tagInput}
                                            onChange={(e) => setTagInput(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter") { e.preventDefault(); addTag() }
                                            }}
                                            className="flex-1"
                                        />
                                        <Button type="button" variant="outline" size="sm" onClick={addTag}>添加</Button>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {(form.watch("tags") || []).map((tag: string) => (
                                            <span key={tag} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                                                {tag}
                                                <button type="button" onClick={() => removeTag(tag)} className="hover:text-blue-900 dark:hover:text-blue-200">×</button>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            </FormItem>

                            <FormField
                                control={form.control}
                                name="notification_group_id"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>{t("NotifierGroup")}</FormLabel>
                                        <Select
                                            onValueChange={(v) => field.onChange(Number(v))}
                                            value={String(field.value)}
                                        >
                                            <FormControl>
                                                <SelectTrigger>
                                                    <SelectValue placeholder={t("NoNotificationGroup")} />
                                                </SelectTrigger>
                                            </FormControl>
                                            <SelectContent>
                                                <SelectItem value="0">
                                                    {t("NoNotificationGroup")}
                                                </SelectItem>
                                                {notifGroupOptions.map((opt) => (
                                                    <SelectItem key={opt.value} value={String(opt.value)}>
                                                        {opt.label}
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
                                name="enable_trigger_task"
                                render={({ field }) => (
                                    <FormItem className="flex items-center justify-between rounded-lg border p-3">
                                        <div>
                                            <FormLabel>{t("EnableTriggerTask")}</FormLabel>
                                        </div>
                                        <FormControl>
                                            <Switch
                                                checked={field.value}
                                                onCheckedChange={field.onChange}
                                            />
                                        </FormControl>
                                    </FormItem>
                                )}
                            />

                            {form.watch("enable_trigger_task") && (
                                <>
                                    <FormField
                                        control={form.control}
                                        name="fail_trigger_tasks"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>{t("TasksToTriggerOnAlert")}</FormLabel>
                                                <FormControl>
                                                    <MultiSelect
                                                        options={cronOptions}
                                                        onValueChange={(e) => {
                                                            field.onChange(e.map(Number))
                                                        }}
                                                        defaultValue={field.value?.map(String)}
                                                    />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={form.control}
                                        name="recover_trigger_tasks"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>{t("TasksToTriggerAfterRecovery")}</FormLabel>
                                                <FormControl>
                                                    <MultiSelect
                                                        options={cronOptions}
                                                        onValueChange={(e) => {
                                                            field.onChange(e.map(Number))
                                                        }}
                                                        defaultValue={field.value?.map(String)}
                                                    />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                </>
                            )}

                            <FormField
                                control={form.control}
                                name="enabled"
                                render={({ field }) => (
                                    <FormItem className="flex items-center justify-between rounded-lg border p-3">
                                        <div>
                                            <FormLabel>{t("Enable")}</FormLabel>
                                        </div>
                                        <FormControl>
                                            <Switch
                                                checked={field.value}
                                                onCheckedChange={field.onChange}
                                            />
                                        </FormControl>
                                    </FormItem>
                                )}
                            />

                            <DialogFooter>
                                <DialogClose asChild>
                                    <Button variant="outline" type="button">
                                        {t("Cancel")}
                                    </Button>
                                </DialogClose>
                                <Button type="submit">
                                    {isEdit ? t("Save") : t("Create")}
                                </Button>
                            </DialogFooter>
                        </form>
                    </Form>
                </ScrollArea>
            </DialogContent>
        </Dialog>
    )
}
