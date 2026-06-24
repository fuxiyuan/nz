import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
    Server, Wifi, Globe, Search, RefreshCw,
    Circle, Clock, Signal, X,
} from "lucide-react";
import { fetchTCPMonitors, fetchServerGroup } from "@/lib/nezha-api";
import type { TCPMonitorItem } from "@/types/nezha-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function StatusBadge({ status, className }: { status?: string; className?: string }) {
    const isOnline = status === "online";
    return (
        <span className={cn(
            "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium",
            isOnline
                ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
            className,
        )}>
            <Circle className={cn("w-1.5 h-1.5 fill-current", isOnline ? "animate-pulse" : "")} />
            {isOnline ? "在线" : "离线"}
        </span>
    );
}

function LatencyIndicator({ latency }: { latency?: number }) {
    if (!latency || latency <= 0) return <span className="text-xs text-muted-foreground">-</span>;
    const getColor = (lat: number) => {
        if (lat < 100) return "text-green-500";
        if (lat < 300) return "text-yellow-500";
        return "text-red-500";
    };
    const getBarWidth = (lat: number) => Math.min((lat / 1000) * 100, 100);
    return (
        <div className="flex items-center gap-2">
            <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
                <div className={cn("h-full rounded-full transition-all duration-500", getColor(latency).replace("text-", "bg-"))}
                    style={{ width: `${getBarWidth(latency)}%` }} />
            </div>
            <span className={cn("text-xs font-mono font-medium", getColor(latency))}>{latency.toFixed(0)}ms</span>
        </div>
    );
}

/** 分组标签 — 纯文字颜色，无外框 */
function GroupPill({ type: groupType, name, color = "blue" }: {
    type: string; name: string; color?: "blue" | "violet";
}) {
    const colorMap = {
        blue: "text-blue-600 dark:text-blue-400",
        violet: "text-violet-600 dark:text-violet-400",
    };
    return (
        <span className={cn("inline-flex items-center gap-1 text-[11px] font-medium", colorMap[color])}>
            <span className="opacity-50">{groupType}</span>
            <span className="opacity-30">·</span>
            <span>{name}</span>
        </span>
    );
}

function MonitorCard({ monitor, regionLabel, deviceTypeLabel }: {
    monitor: TCPMonitorItem;
    regionLabel?: string;
    deviceTypeLabel?: string;
}) {
    const isOnline = monitor.status === "online";

    const lastCheckedText = useMemo(() => {
        if (!monitor.last_checked_at) return "-";
        const now = new Date();
        const checked = new Date(monitor.last_checked_at);
        const diff = Math.floor((now.getTime() - checked.getTime()) / 1000);
        if (diff < 60) return `${diff}秒前`;
        if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
        if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`;
        return `${Math.floor(diff / 86400)}天前`;
    }, [monitor.last_checked_at]);

    return (
        <div className={cn(
            "group relative rounded-2xl border bg-card p-5 transition-all duration-300 hover:shadow-lg hover:-translate-y-0.5",
            isOnline ? "border-green-200/50 dark:border-green-800/30" : "border-red-200/50 dark:border-red-800/30"
        )}>
            <div className={cn(
                "absolute right-4 top-4 h-2 w-2 rounded-full",
                isOnline ? "bg-green-500 shadow-green-500/50" : "bg-red-500 shadow-red-500/50",
                isOnline && "animate-pulse"
            )}
                style={{ boxShadow: `0 0 8px ${isOnline ? "rgb(34 197 94 / 0.5)" : "rgb(239 68 68 / 0.5)"}` }} />

            <div className="flex items-start gap-3 mb-3">
                <div className={cn(
                    "flex h-10 w-10 items-center justify-center rounded-xl transition-colors",
                    isOnline ? "bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400" : "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400"
                )}>
                    <Wifi className="h-5 w-5" />
                </div>
                <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-semibold truncate" title={monitor.name}>{monitor.name}</h3>
                    <div className="mt-1"><StatusBadge status={monitor.status} /></div>
                </div>
            </div>

            <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs">
                    <Globe className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className="font-mono truncate" title={`${monitor.host}:${monitor.port}`}>
                        {monitor.host}:{monitor.port}
                    </span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                    <Signal className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <LatencyIndicator latency={monitor.latency} />
                </div>
                <div className="flex items-center gap-2 text-xs">
                    <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className="text-muted-foreground">{lastCheckedText}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                    <span>Interval: {monitor.interval}s</span>
                    {monitor.enable_ping && (
                        <span className="ml-auto text-xs bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 px-1.5 py-0.5 rounded">ICMP</span>
                    )}
                </div>
            </div>

            {/* 分组 + 标签 — 下半部分 */}
            {(regionLabel || deviceTypeLabel || (monitor.tags || []).length > 0) && (
                <div className="mt-3 pt-3 border-t border-border/50 flex flex-col gap-1.5">
                    {(regionLabel || deviceTypeLabel) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            {regionLabel && <GroupPill type="区域" name={regionLabel} color="blue" />}
                            {deviceTypeLabel && <GroupPill type="设备类型" name={deviceTypeLabel} color="violet" />}
                        </div>
                    )}
                    {(monitor.tags || []).length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                            {(monitor.tags || []).map((tag) => (
                                <span key={tag} className="inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-900/20 dark:text-teal-400 dark:border-teal-800">
                                    {tag}
                                </span>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

/** 分组筛选 Pill */
function GroupFilterChip({ label, active, onClick, onClear }: {
    label: string; active: boolean;
    onClick: () => void; onClear?: () => void;
}) {
    if (active) {
        return (
            <button onClick={onClear} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer">
                {label}<X className="h-3 w-3" />
            </button>
        );
    }
    return (
        <button onClick={onClick} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border border-border bg-background hover:bg-accent hover:text-accent-foreground transition-colors cursor-pointer">
            {label}
        </button>
    );
}

export default function TCPMonitorPage() {
    const { t } = useTranslation();
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<"all" | "online" | "offline">("all");
    const [selectedRegion, setSelectedRegion] = useState<number | null>(null);
    const [selectedDeviceType, setSelectedDeviceType] = useState<number | null>(null);

    const { data: monitorData, isLoading, error } = useQuery({
        queryKey: ["tcp-monitors"], queryFn: () => fetchTCPMonitors(), refetchInterval: 30000,
    });

    const { data: groupData } = useQuery({
        queryKey: ["server-group"], queryFn: () => fetchServerGroup(),
    });

    const { regionGroups, deviceTypeGroups, groupMap } = useMemo(() => {
        const groups = groupData?.data ?? [];
        const map = new Map<number, typeof groups[0]>();
        const regions: { id: number; name: string }[] = [];
        const dts: { id: number; name: string }[] = [];
        for (const g of groups) {
            map.set(g.group.id, g);
            if (g.group.category1 === "region") regions.push({ id: g.group.id, name: g.group.name });
            if (g.group.category1 === "device_type") dts.push({ id: g.group.id, name: g.group.name });
        }
        return { regionGroups: regions, deviceTypeGroups: dts, groupMap: map };
    }, [groupData]);

    const safeGroupIds = (m: TCPMonitorItem): number[] => Array.isArray(m.group_ids) ? m.group_ids : [];

    const getGroupLabels = useMemo(() => {
        return (m: TCPMonitorItem) => {
            let rl: string | undefined, dtl: string | undefined;
            for (const gid of safeGroupIds(m)) {
                const g = groupMap.get(gid); if (!g) continue;
                if (g.group.category1 === "region") rl = g.group.name;
                if (g.group.category1 === "device_type") dtl = g.group.name;
            }
            return { regionLabel: rl, deviceTypeLabel: dtl };
        };
    }, [groupMap]);

    const monitors = monitorData?.data || [];

    const filteredMonitors = useMemo(() => {
        let result = monitors;
        if (search) {
            const q = search.toLowerCase();
            result = result.filter((m) => m.name.toLowerCase().includes(q) || m.host.toLowerCase().includes(q));
        }
        if (statusFilter !== "all") {
            result = result.filter((m) => statusFilter === "online" ? m.status === "online" : m.status !== "online");
        }
        if (selectedRegion !== null) result = result.filter((m) => safeGroupIds(m).includes(selectedRegion));
        if (selectedDeviceType !== null) result = result.filter((m) => safeGroupIds(m).includes(selectedDeviceType));
        return result;
    }, [monitors, search, statusFilter, selectedRegion, selectedDeviceType]);

    const onlineCount = monitors.filter((m) => m.status === "online").length;
    const offlineCount = monitors.length - onlineCount;

    if (error) {
        return (
            <div className="flex flex-col items-center justify-center py-20 gap-4">
                <Server className="h-12 w-12 text-muted-foreground/30" />
                <p className="text-muted-foreground">{t("monitor.fetchError") || "加载失败"}</p>
            </div>
        );
    }

    return (
        <div className="mx-auto w-full max-w-5xl flex flex-col gap-6">
            {/* 统计摘要 */}
            {!isLoading && monitors.length > 0 && (
                <div className="grid grid-cols-3 gap-4">
                    {[
                        { icon: Server, color: "bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400", count: monitors.length, label: "总设备数" },
                        { icon: Circle, color: "bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400 fill-green-600 dark:fill-green-400", count: onlineCount, label: "在线" },
                        { icon: Circle, color: "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 fill-red-600 dark:fill-red-400", count: offlineCount, label: "离线" },
                    ].map(({ icon: Icon, color, count, label }) => (
                        <div key={label} className="rounded-2xl border bg-card p-4 flex items-center gap-4">
                            <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${color}`}><Icon className="h-6 w-6" /></div>
                            <div><p className="text-2xl font-bold">{count}</p><p className="text-xs text-muted-foreground">{label}</p></div>
                        </div>
                    ))}
                </div>
            )}

            {/* 分组筛选 + 搜索 */}
            {!isLoading && monitors.length > 0 && (
                <>
                    {(regionGroups.length > 0 || deviceTypeGroups.length > 0) && (
                        <div className="flex flex-col gap-3">
                            {regionGroups.length > 0 && (
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs text-muted-foreground font-medium">区域</span>
                                    {regionGroups.map((g) => (
                                        <GroupFilterChip key={`r-${g.id}`} label={g.name} active={selectedRegion === g.id}
                                            onClick={() => setSelectedRegion(g.id)} onClear={() => setSelectedRegion(null)} />
                                    ))}
                                </div>
                            )}
                            {deviceTypeGroups.length > 0 && (
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs text-muted-foreground font-medium">设备类型</span>
                                    {deviceTypeGroups.map((g) => (
                                        <GroupFilterChip key={`dt-${g.id}`} label={g.name} active={selectedDeviceType === g.id}
                                            onClick={() => setSelectedDeviceType(g.id)} onClear={() => setSelectedDeviceType(null)} />
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    <div className="flex gap-3 flex-wrap items-center">
                        <div className="relative flex-1 min-w-[180px]">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                            <Input className="pl-10 h-10 rounded-xl" placeholder="搜索设备名称或地址..."
                                value={search} onChange={(e) => setSearch(e.target.value)} />
                        </div>
                        <div className="flex gap-1.5">
                            {(["all", "online", "offline"] as const).map((f) => (
                                <Button key={f} variant={statusFilter === f ? "default" : "outline"} size="sm"
                                    className="rounded-xl h-10" onClick={() => setStatusFilter(f)}>
                                    {f === "all" ? "全部" : f === "online" ? "在线" : "离线"}
                                </Button>
                            ))}
                        </div>
                    </div>
                </>
            )}

            {/* 内容 */}
            {isLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                        <div key={i} className="rounded-2xl border bg-card p-5">
                            <div className="flex items-start gap-3 mb-4">
                                <div className="h-10 w-10 rounded-xl bg-muted animate-pulse" />
                                <div className="flex-1"><div className="h-4 w-24 bg-muted rounded animate-pulse" /><div className="h-3 w-16 bg-muted rounded mt-2 animate-pulse" /></div>
                            </div>
                            <div className="space-y-2.5">{[1, 2, 3].map((j) => <div key={j} className="h-4 w-full bg-muted rounded animate-pulse" />)}</div>
                        </div>
                    ))}
                </div>
            ) : filteredMonitors.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredMonitors.map((m) => {
                        const { regionLabel, deviceTypeLabel } = getGroupLabels(m);
                        return <MonitorCard key={m.id} monitor={m} regionLabel={regionLabel} deviceTypeLabel={deviceTypeLabel} />;
                    })}
                </div>
            ) : (
                <div className="flex flex-col items-center justify-center py-20 gap-4">
                    <Search className="h-12 w-12 text-muted-foreground/30" />
                    <p className="text-muted-foreground">
                        {search || statusFilter !== "all" || selectedRegion || selectedDeviceType ? "未找到匹配的监控项" : "暂无 TCP 监控数据"}
                    </p>
                </div>
            )}
        </div>
    );
}
