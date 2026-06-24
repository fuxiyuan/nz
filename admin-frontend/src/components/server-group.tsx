import { createServerGroup, updateServerGroup } from "@/api/server-group"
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
import { IconButton } from "@/components/xui/icon-button"
import { MultiSelect } from "@/components/xui/multi-select"
import { useServer } from "@/hooks/useServer"
import { ModelServerGroupResponseItem } from "@/types"
import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { KeyedMutator } from "swr"
import { z } from "zod"

interface ServerGroupCardProps {
    data?: ModelServerGroupResponseItem
    mutate: KeyedMutator<ModelServerGroupResponseItem[]>
    groupType?: string
}

const serverGroupFormSchema = z.object({
    name: z.string().min(1),
    servers: z.array(z.number()).default([]),
    category1: z.string().default(""),
})

export const ServerGroupCard: React.FC<ServerGroupCardProps> = ({ data, mutate, groupType }) => {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)

    const form = useForm<z.infer<typeof serverGroupFormSchema>>({
        resolver: zodResolver(serverGroupFormSchema) as any,
        defaultValues: data
            ? {
                name: data.group.name,
                servers: data.servers || [],
                category1: data.group.category1 || "",
            }
            : {
                name: "",
                servers: [],
                category1: "",
            },
    })

    const onSubmit = async (values: z.infer<typeof serverGroupFormSchema>) => {
        console.log("[ServerGroup] onSubmit called", { id: data?.group.id, groupType, values })
        try {
            const payload = { ...values, category2: "", type: groupType || "server" }
            if (data?.group.id) {
                await updateServerGroup(data.group.id, payload)
                toast(t("UpdatedSuccessfully"))
            } else {
                await createServerGroup(payload)
                toast(t("CreatedSuccessfully"))
            }
            setOpen(false)
            mutate()
            form.reset()
        } catch (e: any) {
            console.error("[ServerGroup] onSubmit error", e)
            toast(t("Error"), { description: e.message || String(e) })
        }
    }

    const onValidationError = (errors: any) => {
        console.error("[ServerGroup] form validation errors:", errors)
        toast(t("Error"), { description: t("Results.UnExpectedError") })
    }

    const { servers } = useServer()
    const serverList = servers?.map((s) => ({
        value: `${s.id}`,
        label: s.name,
    })) || [{ value: "", label: "" }]

    const isEdit = !!data

    return (
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) form.reset() }}>
            <DialogTrigger asChild>
                {isEdit ? <IconButton variant="outline" icon="edit" /> : <IconButton icon="plus" />}
            </DialogTrigger>
            <DialogContent className="sm:max-w-xl">
                <DialogHeader>
                    <DialogTitle>
                        {isEdit
                            ? groupType === "web"
                                ? t("EditWebGroup")
                                : groupType === "tcp"
                                    ? t("EditTCPGroup")
                                    : t("EditServerGroup")
                            : groupType === "web"
                                ? t("CreateWebGroup")
                                : groupType === "tcp"
                                    ? t("CreateTCPGroup")
                                    : t("CreateServerGroup")
                        }
                    </DialogTitle>
                    <DialogDescription />
                </DialogHeader>
                <ScrollArea className="max-h-[calc(100dvh-12rem)]">
                    <Form {...form}>
                        <form onSubmit={form.handleSubmit(onSubmit, onValidationError)} className="space-y-4 px-1">
                            <FormField
                                control={form.control}
                                name="name"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>{t("Name")}</FormLabel>
                                        <FormControl>
                                            <Input placeholder="Group Name" {...field} />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            {groupType !== "server" && (
                                <FormField
                                    control={form.control}
                                    name="category1"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("GroupType")}</FormLabel>
                                            <FormControl>
                                                <Select
                                                    value={field.value || ""}
                                                    onValueChange={field.onChange}
                                                >
                                                    <SelectTrigger>
                                                        <SelectValue placeholder={t("SelectGroupType")} />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {groupType === "tcp" ? (
                                                            <>
                                                                <SelectItem value="region">{t("Region")}</SelectItem>
                                                                <SelectItem value="device_type">{t("DeviceType")}</SelectItem>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <SelectItem value="business">{t("Business")}</SelectItem>
                                                                <SelectItem value="function">{t("Function")}</SelectItem>
                                                            </>
                                                        )}
                                                    </SelectContent>
                                                </Select>
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            )}

                            {groupType === "server" && (
                                <FormField
                                    control={form.control}
                                    name="servers"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t("Server")}</FormLabel>
                                            <FormControl>
                                                <MultiSelect
                                                    options={serverList}
                                                    onValueChange={(e) => {
                                                        const arr = e.map(Number)
                                                        field.onChange(arr)
                                                    }}
                                                    defaultValue={(field.value || []).map(String)}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            )}

                            <DialogFooter>
                                <DialogClose asChild>
                                    <Button type="button" variant="secondary">
                                        {t("Close")}
                                    </Button>
                                </DialogClose>
                                <Button type="submit">
                                    {t("Confirm")}
                                </Button>
                            </DialogFooter>
                        </form>
                    </Form>
                </ScrollArea>
            </DialogContent>
        </Dialog>
    )
}
