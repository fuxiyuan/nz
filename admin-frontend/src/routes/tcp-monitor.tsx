import { swrFetcher } from "@/api/api"
import { deleteTCPMonitor, decommissionTCPMonitor, recommissionTCPMonitor, batchDecommissionTCPMonitor, batchRecommissionTCPMonitor, TCPMonitor } from "@/api/monitor"
import { ActionButtonGroup } from "@/components/action-button-group"
import { HeaderButtonGroup } from "@/components/header-button-group"
import { TCPMonitorCard } from "@/components/tcp-monitor"
import { MonitorHistoryDialog } from "@/components/monitor-history"
import { MonitorImportDialog } from "@/components/monitor-import-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { ModelServerGroupResponseItem } from "@/types"
import { ColumnDef, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table"
import { useMemo, useState, useEffect } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import useSWR from "swr"
import { Search, RotateCcw, Plus, Upload, X, Check } from "lucide-react"

export default function TCPMonitorPage() {
    const { t } = useTranslation()
    const [regionGroupId, setRegionGroupId] = useState<number | undefined>(undefined)
    const [deviceTypeGroupId, setDeviceTypeGroupId] = useState<number | undefined>(undefined)
    const [search, setSearch] = useState("")
    const [statusFilter, setStatusFilter] = useState<"all" | "online" | "offline">("all")
    const swrKey = useMemo(() => {
        const params = new URLSearchParams()
        if (regionGroupId !== undefined) params.set("group_id", String(regionGroupId))
        if (deviceTypeGroupId !== undefined) params.set("group_id2", String(deviceTypeGroupId))
        if (search) params.set("search", search)
        const qs = params.toString()
        return qs ? `/api/v1/tcp-monitor?${qs}` : "/api/v1/tcp-monitor"
    }, [regionGroupId, deviceTypeGroupId, search])
    const { data, mutate, error, isLoading } = useSWR<TCPMonitor[]>(
        swrKey,
        swrFetcher,
        { refreshInterval: 30000 },
    )

    // 获取全部分组用于解析名称
    const { data: allGroups } = useSWR<ModelServerGroupResponseItem[]>("/api/v1/server-group", swrFetcher)

    const groupMap = useMemo(() => {
        const m = new Map<number, string>()
        for (const g of allGroups || []) {
            m.set(g.group.id, g.group.name)
        }
        return m
    }, [allGroups])

    const groupCategoryMap = useMemo(() => {
        const m = new Map<number, string>()
        for (const g of allGroups || []) {
            m.set(g.group.id, g.group.category1 || "")
        }
        return m
    }, [allGroups])

    const regionGroups = useMemo(
        () => (allGroups || []).filter((g) => g.group.category1 === "region"),
        [allGroups],
    )
    const deviceTypeGroups = useMemo(
        () => (allGroups || []).filter((g) => g.group.category1 === "device_type"),
        [allGroups],
    )

    useEffect(() => {
        if (error)
            toast(t("Error"), {
                description: t("Results.ErrorFetchingResource", {
                    error: error.message,
                }),
            })
    }, [error])

    const getGroupNames = (monitor: TCPMonitor) => {
        return (monitor.group_ids || [])
            .map((id) => groupMap.get(id) || `#${id}`)
            .join("、")
    }

    const columns: ColumnDef<TCPMonitor>[] = [
        {
            id: "select",
            header: ({ table }) => (
                <Checkbox
                    checked={
                        table.getIsAllPageRowsSelected() ||
                        (table.getIsSomePageRowsSelected() && "indeterminate")
                    }
                    onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
                    aria-label="Select all"
                />
            ),
            cell: ({ row }) => (
                <Checkbox
                    checked={row.getIsSelected()}
                    onCheckedChange={(value) => row.toggleSelected(!!value)}
                    aria-label="Select row"
                />
            ),
            enableSorting: false,
            enableHiding: false,
        },
        {
            header: "ID",
            accessorKey: "id",
        },
        {
            header: t("Name"),
            accessorFn: (row) => row.name,
            accessorKey: "name",
            cell: ({ row }) => (
                <div className="max-w-32 whitespace-normal break-words">{row.original.name}</div>
            ),
        },
        {
            header: t("Host"),
            accessorKey: "host",
        },
        {
            header: t("Port"),
            accessorKey: "port",
            accessorFn: (row) => row.port || "-",
        },
        {
            header: "区域",
            accessorFn: (row) => getGroupNames(row),
            cell: ({ row }) => {
                const ids = (row.original.group_ids || []).filter((id) => groupCategoryMap.get(id) === "region")
                if (ids.length === 0) return <span className="text-muted-foreground">-</span>
                return (
                    <div className="flex flex-wrap gap-1">
                        {ids.map((id) => (
                            <span key={id} className="inline-block px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-xs dark:bg-blue-900/30 dark:text-blue-400">
                                {groupMap.get(id) || `#${id}`}
                            </span>
                        ))}
                    </div>
                )
            },
        },
        {
            header: "设备类型",
            accessorFn: (row) => getGroupNames(row),
            cell: ({ row }) => {
                const ids = (row.original.group_ids || []).filter((id) => groupCategoryMap.get(id) === "device_type")
                if (ids.length === 0) return <span className="text-muted-foreground">-</span>
                return (
                    <div className="flex flex-wrap gap-1">
                        {ids.map((id) => (
                            <span key={id} className="inline-block px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 text-xs dark:bg-violet-900/30 dark:text-violet-400">
                                {groupMap.get(id) || `#${id}`}
                            </span>
                        ))}
                    </div>
                )
            },
        },
        {
            header: "标签",
            accessorFn: (row) => (row.tags || []).join(","),
            cell: ({ row }) => {
                const tags = row.original.tags || []
                if (tags.length === 0) return <span className="text-muted-foreground">-</span>
                return (
                    <div className="flex flex-wrap gap-1">
                        {tags.map((t) => (
                            <span key={t} className="inline-block px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-xs dark:bg-blue-900/30 dark:text-blue-400">
                                {t}
                            </span>
                        ))}
                    </div>
                )
            },
        },
        {
            header: t("ICMPPing"),
            accessorKey: "enable_ping",
            accessorFn: (row) => row.enable_ping,
            cell: ({ row }) => (
                <span className={row.original.enable_ping ? "text-green-600" : "text-gray-400"}>
                    {row.original.enable_ping ? t("Enabled") : t("Disabled")}
                </span>
            ),
        },
        {
            header: t("Interval"),
            accessorKey: "interval",
            accessorFn: (row) => row.interval + "s",
        },
        {
            header: t("Timeout"),
            accessorKey: "timeout",
            accessorFn: (row) => row.timeout + "s",
        },
        {
            header: t("Status"),
            accessorKey: "status",
            accessorFn: (row) => row.status,
            cell: ({ row }) => {
                const status = row.original.status
                const d = row.original.decommissioned
                let color = "text-gray-400"
                let label = ""
                if (d) {
                    color = "text-gray-500"
                    label = t("Decommissioned")
                } else if (status === "online") {
                    color = "text-green-600 dark:text-green-400"
                    label = t("Online")
                } else {
                    color = "text-red-600 dark:text-red-400"
                    label = t("Offline")
                }
                return <span className={color}>{label}</span>
            },
        },
        {
            header: t("Latency"),
            accessorKey: "latency",
            accessorFn: (row) => row.latency,
            cell: ({ row }) => (
                <span className="font-mono text-xs">
                    {row.original.latency > 0 ? row.original.latency.toFixed(2) + " ms" : "-"}
                </span>
            ),
        },
        {
            header: t("LastChecked"),
            accessorKey: "last_checked_at",
            accessorFn: (row) => row.last_checked_at,
            cell: ({ row }) => (
                <span className="text-xs text-muted-foreground">
                    {row.original.last_checked_at
                        ? new Date(row.original.last_checked_at).toLocaleString()
                        : "-"}
                </span>
            ),
        },
        {
            id: "actions",
            header: t("Actions"),
            cell: ({ row }) => {
                const s = row.original
                return (
                    <ActionButtonGroup
                        className="flex gap-2"
                        delete={{ fn: deleteTCPMonitor, id: s.id, mutate: mutate }}
                    >
                        <TCPMonitorCard mutate={mutate} data={s} />
                        <MonitorHistoryDialog monitorId={s.id} monitorType="tcp" />
                        {s.status === "offline" && !s.decommissioned && (
                            <button
                                onClick={async () => {
                                    await decommissionTCPMonitor(s.id)
                                    toast(t("DecommissionedSuccessfully"))
                                    mutate()
                                }}
                                title={t("Decommission")}
                                className="p-1 rounded hover:bg-accent"
                            >
                                ❌
                            </button>
                        )}
                        {s.decommissioned && s.status === "online" && (
                            <button
                                onClick={async () => {
                                    await recommissionTCPMonitor(s.id)
                                    toast(t("RecommissionedSuccessfully"))
                                    mutate()
                                }}
                                title={t("Recommission")}
                                className="p-1 rounded hover:bg-accent"
                            >
                                ✔️
                            </button>
                        )}
                    </ActionButtonGroup>
                )
            },
        },
    ]

    const dataCache = useMemo(() => {
        let result = data ?? []
        if (statusFilter !== "all") {
            result = result.filter((item) => {
                if (statusFilter === "online") {
                    return item.status === "online" && !item.decommissioned
                }
                if (statusFilter === "offline") {
                    return item.status === "offline" || item.decommissioned
                }
                return true
            })
        }
        return result
    }, [data, statusFilter])

    const table = useReactTable({
        data: dataCache,
        columns,
        getCoreRowModel: getCoreRowModel(),
    })

    const selectedRows = table.getSelectedRowModel().rows
    const decommissionableRows = selectedRows.filter(
        (r) => r.original.status === "offline" && !r.original.decommissioned
    )
    const recommissionableRows = selectedRows.filter(
        (r) => r.original.decommissioned && r.original.status === "online"
    )

    const handleBatchDecommission = async () => {
        const ids = decommissionableRows.map((r) => r.original.id)
        if (ids.length === 0) return
        try {
            await batchDecommissionTCPMonitor(ids)
            toast(t("DecommissionedSuccessfully"))
            mutate()
        } catch (err: any) {
            toast(t("Error"), { description: err.message })
        }
    }

    const handleBatchRecommission = async () => {
        const ids = recommissionableRows.map((r) => r.original.id)
        if (ids.length === 0) return
        try {
            await batchRecommissionTCPMonitor(ids)
            toast(t("RecommissionedSuccessfully"))
            mutate()
        } catch (err: any) {
            toast(t("Error"), { description: err.message })
        }
    }

    return (
        <div className="px-3 max-w-7xl mx-auto">
            <h1 className="text-3xl font-bold tracking-tight mt-6 mb-3">{t("TCPMonitor")}</h1>
            <div className="flex gap-2 flex-wrap items-center mb-4">
                {/* 搜索框 */}
                <div className="relative">
                    <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                        className="w-44 h-9 text-xs pl-8"
                        placeholder={t("SearchPlaceholderTCP")}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>

                {/* 区域筛选 */}
                <Select
                    value={regionGroupId !== undefined ? String(regionGroupId) : "all"}
                    onValueChange={(v) =>
                        setRegionGroupId(v === "all" ? undefined : Number(v))
                    }
                >
                    <SelectTrigger className="w-32" title={t("Region")}>
                        <SelectValue placeholder={t("Region")} />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">{t("AllRegions")}</SelectItem>
                        {regionGroups.map((g) => (
                            <SelectItem key={g.group.id} value={String(g.group.id)}>
                                {g.group.name}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>

                {/* 设备类型筛选 */}
                <Select
                    value={deviceTypeGroupId !== undefined ? String(deviceTypeGroupId) : "all"}
                    onValueChange={(v) =>
                        setDeviceTypeGroupId(v === "all" ? undefined : Number(v))
                    }
                >
                    <SelectTrigger className="w-32" title={t("DeviceType")}>
                        <SelectValue placeholder={t("DeviceType")} />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">{t("AllDeviceTypes")}</SelectItem>
                        {deviceTypeGroups.map((g) => (
                            <SelectItem key={g.group.id} value={String(g.group.id)}>
                                {g.group.name}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>

                {/* 状态筛选 */}
                <Select
                    value={statusFilter}
                    onValueChange={(v) => setStatusFilter(v as "all" | "online" | "offline")}
                >
                    <SelectTrigger className="w-32" title={t("Status")}>
                        <SelectValue placeholder={t("Status")} />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">{t("AllStatus")}</SelectItem>
                        <SelectItem value="online">{t("Online")}</SelectItem>
                        <SelectItem value="offline">{t("Offline")} / {t("Decommissioned")}</SelectItem>
                    </SelectContent>
                </Select>

                {/* 重置按钮 */}
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    onClick={() => {
                        setRegionGroupId(undefined)
                        setDeviceTypeGroupId(undefined)
                        setSearch("")
                        setStatusFilter("all")
                    }}
                    title={t("Reset")}
                >
                    <RotateCcw className="w-4 h-4" />
                </Button>

                <div className="flex-1" />

                {/* 添加按钮 */}
                <TCPMonitorCard
                    mutate={mutate}
                    trigger={
                        <Button variant="outline" size="icon" className="h-9 w-9" title={t("AddTCPMonitor")}>
                            <Plus className="w-4 h-4" />
                        </Button>
                    }
                />

                {/* 批量导入 */}
                <MonitorImportDialog
                    monitorType="tcp"
                    onSuccess={() => mutate()}
                    trigger={
                        <Button variant="outline" size="icon" className="h-9 w-9" title={t("ImportTooltip")}>
                            <Upload className="w-4 h-4" />
                        </Button>
                    }
                />

                {/* 批量下线 */}
                <Button
                    variant="outline"
                    size="icon"
                    className="h-9 w-9"
                    onClick={handleBatchDecommission}
                    disabled={decommissionableRows.length === 0}
                    title={t("DecommissionTooltip")}
                >
                    <X className="w-4 h-4" />
                </Button>

                {/* 批量上线 */}
                <Button
                    variant="outline"
                    size="icon"
                    className="h-9 w-9"
                    onClick={handleBatchRecommission}
                    disabled={recommissionableRows.length === 0}
                    title={t("RecommissionTooltip")}
                >
                    <Check className="w-4 h-4" />
                </Button>

                {/* 删除按钮 */}
                <HeaderButtonGroup
                    className="flex gap-2 flex-wrap shrink-0"
                    delete={{
                        fn: deleteTCPMonitor,
                        id: selectedRows.map((r) => r.original.id),
                        mutate: mutate,
                    }}
                />
            </div>

            <Table>
                <TableHeader>
                    {table.getHeaderGroups().map((headerGroup) => (
                        <TableRow key={headerGroup.id}>
                            {headerGroup.headers.map((header) => (
                                <TableHead key={header.id} className="text-sm">
                                    {header.isPlaceholder
                                        ? null
                                        : flexRender(
                                            header.column.columnDef.header,
                                            header.getContext(),
                                        )}
                                </TableHead>
                            ))}
                        </TableRow>
                    ))}
                </TableHeader>
                <TableBody>
                    {isLoading ? (
                        <TableRow>
                            <TableCell colSpan={columns.length} className="h-24 text-center">
                                {t("Loading")}...
                            </TableCell>
                        </TableRow>
                    ) : table.getRowModel().rows?.length ? (
                        table.getRowModel().rows.map((row) => (
                            <TableRow key={row.id} data-state={row.getIsSelected() && "selected"}>
                                {row.getVisibleCells().map((cell) => (
                                    <TableCell key={cell.id} className="text-xsm">
                                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                    </TableCell>
                                ))}
                            </TableRow>
                        ))
                    ) : (
                        <TableRow>
                            <TableCell colSpan={columns.length} className="h-24 text-center">
                                {t("NoResults")}
                            </TableCell>
                        </TableRow>
                    )}
                </TableBody>
            </Table>
        </div>
    )
}
