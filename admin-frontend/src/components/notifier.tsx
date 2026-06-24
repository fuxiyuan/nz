import { createNotification, updateNotification } from "@/api/notification"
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
import { ScrollArea } from "@/components/ui/scroll-area"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { IconButton } from "@/components/xui/icon-button"
import { asOptionalField } from "@/lib/utils"
import { ModelNotification } from "@/types"
import { nrequestMethods, nrequestTypes } from "@/types"
import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { KeyedMutator } from "swr"
import { z } from "zod"

import { Textarea } from "./ui/textarea"

interface NotifierCardProps {
    data?: ModelNotification
    mutate: KeyedMutator<ModelNotification[]>
}

const notificationFormSchema = z.object({
    name: z.string().min(1),
    url: z.string().url(),
    request_method: z.coerce.number().int().min(1).max(255),
    request_type: z.coerce.number().int().min(1).max(255),
    request_header: z.string(),
    request_body: z.string(),
    verify_tls: asOptionalField(z.boolean()),
    skip_check: asOptionalField(z.boolean()),
    format_metric_units: asOptionalField(z.boolean()),
})

export const NotifierCard: React.FC<NotifierCardProps> = ({ data, mutate }) => {
    const { t } = useTranslation()
    type NotificationFormInput = z.input<typeof notificationFormSchema>
    type NotificationFormData = z.output<typeof notificationFormSchema>
    type NotificationDefaults = ModelNotification & Partial<Pick<NotificationFormData, "skip_check">>
    const notificationDefaults: NotificationDefaults | undefined = data

    const form = useForm<NotificationFormInput, unknown, NotificationFormData>({
        resolver: zodResolver(notificationFormSchema),
        defaultValues: data
            ? {
                name: data.name ?? "",
                url: data.url ?? "",
                request_method: data.request_method ?? 1,
                request_type: data.request_type ?? 1,
                request_header: data.request_header ?? "",
                request_body: data.request_body ?? "",
                verify_tls: data.verify_tls ?? false,
                skip_check: notificationDefaults?.skip_check ?? false,
                format_metric_units: data.format_metric_units ?? false,
            }
            : {
                name: "",
                url: "",
                request_method: 1,
                request_type: 1,
                request_header: "",
                request_body: "",
                verify_tls: false,
                skip_check: false,
                format_metric_units: false,
            },
        resetOptions: {
            keepDefaultValues: false,
        },
    })

    const [open, setOpen] = useState(false)

    const onSubmit = async (values: NotificationFormData) => {
        try {
            if (data?.id) {
                await updateNotification(data.id, values)
            } else {
                await createNotification(values)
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
                                {data ? t("EditNotifier") : t("CreateNotifier")}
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
                                                <Input placeholder="My Notifier" {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="url"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>URL</FormLabel>
                                            <FormControl>
                                                <Input {...field} />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="request_method"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("RequestMethod")}</FormLabel>
                                            <Select
                                                onValueChange={field.onChange}
                                                defaultValue={`${field.value}`}
                                            >
                                                <FormControl>
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Request Method" />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    {Object.entries(nrequestMethods).map(
                                                        ([k, v]) => (
                                                            <SelectItem key={k} value={k}>
                                                                {v}
                                                            </SelectItem>
                                                        ),
                                                    )}
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="request_type"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("Type")}</FormLabel>
                                            <Select
                                                onValueChange={field.onChange}
                                                defaultValue={`${field.value}`}
                                            >
                                                <FormControl>
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Request Type" />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    {Object.entries(nrequestTypes).map(([k, v]) => (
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
                                    name="request_header"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("RequestHeader")}</FormLabel>
                                            <FormControl>
                                                <Textarea
                                                    className="resize-y"
                                                    placeholder='{"User-Agent":"Nezha-Agent"}'
                                                    {...field}
                                                />
                                            </FormControl>
                                            <div className="flex gap-2 mt-1">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => {
                                                        try {
                                                            const obj = JSON.parse(field.value || "{}")
                                                            field.onChange(JSON.stringify(obj, null, 2))
                                                        } catch {
                                                            toast(t("Error"), { description: "Invalid JSON" })
                                                        }
                                                    }}
                                                >
                                                    {t("FormatJSON")}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => field.onChange("")}
                                                >
                                                    {t("Clear")}
                                                </Button>
                                            </div>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="request_body"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("RequestBody")}</FormLabel>
                                            <FormControl>
                                                <Textarea
                                                    className="resize-y h-[240px]"
                                                    placeholder={[
                                                        "可用模板变量（占位符）：",
                                                        "",
                                                        "【公共变量】",
                                                        "#NEZHA#           — 通知消息正文",
                                                        "#DATETIME#         — 当前时间",
                                                        "",
                                                        "【服务器信息变量 — 监控告警/恢复时可用】",
                                                        "#SERVER.NAME#             — 服务器名称",
                                                        "#SERVER.ID#               — 服务器 ID",
                                                        "#SERVER.IP#               — 服务器 IP",
                                                        "#SERVER.IPV4#             — IPv4地址",
                                                        "#SERVER.IPV6#             — IPv6地址",
                                                        "#SERVER.CPU#              — CPU 使用率（已格式化/原始取决于设置）",
                                                        "#SERVER.MEM#              — 内存使用率",
                                                        "#SERVER.SWAP#             — 交换空间使用率",
                                                        "#SERVER.DISK#             — 磁盘使用率",
                                                        "#SERVER.SPEEDIN#          — 入站网速",
                                                        "#SERVER.SPEEDOUT#         — 出站网速",
                                                        "#SERVER.TRANSFERIN#       — 累计入站流量",
                                                        "#SERVER.TRANSFEROUT#      — 累计出站流量",
                                                        "#SERVER.LOAD1#            — 1分钟负载",
                                                        "#SERVER.LOAD5#            — 5分钟负载",
                                                        "#SERVER.LOAD15#           — 15分钟负载",
                                                        "#SERVER.TCPCONNCOUNT#     — TCP连接数",
                                                        "#SERVER.UDPCONNCOUNT#     — UDP连接数",
                                                        "#SERVER.CPUUSED#          — CPU 原始值",
                                                        "#SERVER.MEMUSED#          — 内存已用原始值",
                                                        "#SERVER.MEMTOTAL#         — 内存总量",
                                                        "#SERVER.NETINSPEED#       — 入站网速原始值",
                                                        "#SERVER.NETOUTSPEED#      — 出站网速原始值",
                                                        "",
                                                        "【Web监控变量 — Web/TCP监控告警时可用】",
                                                        "#WEB.NAME#         — Web监控名称",
                                                        "#WEB.URL#          — 监控URL",
                                                        "#WEB.METHOD#       — HTTP方法",
                                                        "#WEB.DELAY#        — 响应延迟(ms)",
                                                        "#WEB.STATUS#       — 状态（UP/DOWN）",
                                                        "",
                                                        "【TCP监控变量 — Web/TCP监控告警时可用】",
                                                        "#TCP.NAME#         — TCP监控名称",
                                                        "#TCP.HOST#         — 目标主机",
                                                        "#TCP.PORT#         — 目标端口",
                                                        "#TCP.DELAY#        — 连接延迟(ms)",
                                                        "#TCP.STATUS#       — 状态（UP/DOWN）",
                                                        "",
                                                        "示例 JSON 请求体：",
                                                        "{",
                                                        '  "msg":"#NEZHA#",',
                                                        '  "server":"#SERVER.NAME#",',
                                                        '  "cpu":"#SERVER.CPU#",',
                                                        '  "time":"#DATETIME#"',
                                                        "}"
                                                    ].join("\n")}
                                                    {...field}
                                                />
                                            </FormControl>
                                            <div className="flex gap-2 mt-1">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => {
                                                        try {
                                                            const obj = JSON.parse(field.value || "{}")
                                                            field.onChange(JSON.stringify(obj, null, 2))
                                                        } catch {
                                                            toast(t("Error"), { description: "Invalid JSON" })
                                                        }
                                                    }}
                                                >
                                                    {t("FormatJSON")}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => field.onChange("")}
                                                >
                                                    {t("Clear")}
                                                </Button>
                                            </div>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="verify_tls"
                                    render={({ field }) => (
                                        <FormItem className="flex items-center space-x-2">
                                            <FormControl>
                                                <div className="flex items-center gap-2">
                                                    <Checkbox
                                                        checked={field.value === true}
                                                        onCheckedChange={field.onChange}
                                                    />
                                                    <Label className="text-sm">
                                                        {t("VerifyTLS")}
                                                    </Label>
                                                </div>
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="skip_check"
                                    render={({ field }) => (
                                        <FormItem className="flex items-center space-x-2">
                                            <FormControl>
                                                <div className="flex items-center gap-2">
                                                    <Checkbox
                                                        checked={field.value === true}
                                                        onCheckedChange={field.onChange}
                                                    />
                                                    <Label className="text-sm">
                                                        {t("DoNotSendTestMessage")}
                                                    </Label>
                                                </div>
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                                <FormField
                                    control={form.control}
                                    name="format_metric_units"
                                    render={({ field }) => (
                                        <FormItem className="flex items-center space-x-2">
                                            <FormControl>
                                                <div className="flex items-center gap-2">
                                                    <Checkbox
                                                        checked={field.value === true}
                                                        onCheckedChange={field.onChange}
                                                    />
                                                    <Label className="text-sm">
                                                        {t("FormatMetricUnits")}
                                                    </Label>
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
