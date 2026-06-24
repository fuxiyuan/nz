import { swrFetcher } from "@/api/api"
import { deleteWebMonitor, WebMonitor } from "@/api/monitor"
import { ActionButtonGroup } from "@/components/action-button-group"
import { HeaderButtonGroup } from "@/components/header-button-group"
import { WebMonitorCard } from "@/components/web-monitor"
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
import { Search, RotateCcw, Plus, Upload } from "lucide-react"

export default function WebMonitorPage() {
    const { t } = useTranslation()
    const [businessGroupId, setBusinessGroupId] = useState<number | undefined>(undefined)
    const [functionGroupId, setFunctionGroupId] = useState<number | undefined>(undefined)
    const [search, setSearch] = useState("")
    const [statusFilter, setStatusFilter] = useState<"all" | "online" | "offline">("all")

    const swrKey = useMemo(() => {
        const params = new URLSearchParams()
        if (businessGroupId !== undefined) params.set("group_id", String(businessGroupId))
        if (functionGroupId !== undefined) params.set("group_id2", String(functionGroupId))
        if (search) params.set("search", search)
        const qs = params.toString()
        return qs ? `/api/v1/web-monitor?${qs}` : "/api/v1/web-monitor"
    }, [businessGroupId, functionGroupId, search])
    const { data, mutate, error, isLoading } = useSWR<WebMonitor[]>(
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

    const businessGroups = useMemo(
        () => (allGroups || []).filter((g) => g.group.category1 === "business"),
        [allGroups],
    )
    const functionGroups = useMemo(
        () => (allGroups || []).filter((g) => g.group.category1 === "function"),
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

    const getGroupNames = (monitor: WebMonitor) => {
        return (monitor.group_ids || [])
            .map((id) => groupMap.get(id) || `#${id}`)
            .join("、")
    }

    const columns: ColumnDef<WebMonitor>[] = [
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
            header: "URL",
            accessorKey: "url",
            cell: ({ row }) => (
                <div className="max-w-48 truncate text-xs font-mono" title={row.original.url}>
                    {row.original.url}
                </div>
            ),
        },
        {
            header: t("Method"),
            accessorKey: "method",
        },
        {
            header: "业务",
            accessorFn: (row) => getGroupNames(row),
            cell: ({ row }) => {
                const ids = (row.original.group_ids || []).filter((id) => groupCategoryMap.get(id) === "business")
                if (ids.length === 0) return <span className="text-muted-foreground">-</span>
                return (
                    <div className="flex flex-wrap gap-1">
                        {ids.map((id) => (
                            <span key={id} className="inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-xs dark:bg-amber-900/30 dark:text-amber-400">
                                {groupMap.get(id) || `#${id}`}
                            </span>
                        ))}
                    </div>
                )
            },
        },
        {
            header: "功能",
            accessorFn: (row) => getGroupNames(row),
            cell: ({ row }) => {
                const ids = (row.original.group_ids || []).filter((id) => groupCategoryMap.get(id) === "function")
                if (ids.length === 0) return <span className="text-muted-foreground">-</span>
                return (
                    <div className="flex flex-wrap gap-1">
                        {ids.map((id) => (
                            <span key={id} className="inline-block px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-xs dark:bg-emerald-900/30 dark:text-emerald-400">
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
                            <span key={t} className="inline-block px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-xs dark:bg-purple-900/30 dark:text-purple-400">
                                {t}
                            </span>
                        ))}
                    </div>
                )
            },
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
                let color = "text-red-600 dark:text-red-400"
                let label = t("Offline")
                if (status === "online") {
                    color = "text-green-600 dark:text-green-400"
                    label = t("Online")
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
                        delete={{ fn: deleteWebMonitor, id: s.id, mutate: mutate }}
                    >
                        <WebMonitorCard mutate={mutate} data={s} />
                        <MonitorHistoryDialog monitorId={s.id} monitorType="web" />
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
                    return item.status === "online"
                }
                if (statusFilter === "offline") {
                    return item.status === "offline"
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

    return (
        <div className="px-3 max-w-7xl mx-auto">
            <h1 className="text-3xl font-bold tracking-tight mt-6 mb-3">{t("WebMonitor")}</h1>
            <div className="flex gap-2 flex-wrap items-center mb-4">
                {/* 搜索框 */}
                <div className="relative">
                    <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                        className="w-44 h-9 text-xs pl-8"
                        placeholder={t("SearchPlaceholderWeb")}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>

                {/* 业务筛选 */}
                <Select
                    value={businessGroupId !== undefined ? String(businessGroupId) : "all"}
                    onValueChange={(v) =>
                        setBusinessGroupId(v === "all" ? undefined : Number(v))
                    }
                >
                    <SelectTrigger className="w-32" title={t("Business")}>
                        <SelectValue placeholder={t("Business")} />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">{t("AllBusinesses")}</SelectItem>
                        {businessGroups.map((g) => (
                            <SelectItem key={g.group.id} value={String(g.group.id)}>
                                {g.group.name}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>

                {/* 功能筛选 */}
                <Select
                    value={functionGroupId !== undefined ? String(functionGroupId) : "all"}
                    onValueChange={(v) =>
                        setFunctionGroupId(v === "all" ? undefined : Number(v))
                    }
                >
                    <SelectTrigger className="w-32" title={t("Function")}>
                        <SelectValue placeholder={t("Function")} />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">{t("AllFunctions")}</SelectItem>
                        {functionGroups.map((g) => (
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
                        <SelectItem value="offline">{t("Offline")}</SelectItem>
                    </SelectContent>
                </Select>

                {/* 重置按钮 */}
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    onClick={() => {
                        setBusinessGroupId(undefined)
                        setFunctionGroupId(undefined)
                        setSearch("")
                        setStatusFilter("all")
                    }}
                    title={t("Reset")}
                >
                    <RotateCcw className="w-4 h-4" />
                </Button>

                <div className="flex-1" />

                {/* 添加按钮 */}
                <WebMonitorCard
                    mutate={mutate}
                    trigger={
                        <Button variant="outline" size="icon" className="h-9 w-9" title={t("AddWebMonitor")}>
                            <Plus className="w-4 h-4" />
                        </Button>
                    }
                />

                {/* 批量导入 */}
                <MonitorImportDialog
                    monitorType="web"
                    onSuccess={() => mutate()}
                    trigger={
                        <Button variant="outline" size="icon" className="h-9 w-9" title={t("ImportTooltip")}>
                            <Upload className="w-4 h-4" />
                        </Button>
                    }
                />

                {/* 删除按钮 */}
                <HeaderButtonGroup
                    className="flex gap-2 flex-wrap shrink-0"
                    delete={{
                        fn: deleteWebMonitor,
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
