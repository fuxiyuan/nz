import { getWebMonitorHistory, getTCPMonitorHistory, MonitorHistory } from "@/api/monitor"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { IconButton } from "@/components/xui/icon-button"
import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

interface MonitorHistoryDialogProps {
    monitorId: number
    monitorType: "web" | "tcp"
}

// 延迟趋势图组件（带竖线悬停交互）
function MonitorChart({ dataPoints }: { dataPoints: { ts: number; delay: number; status: number }[] }) {
    const containerRef = useRef<HTMLDivElement>(null)
    const [hoverIdx, setHoverIdx] = useState<number | null>(null)

    const pts = dataPoints
    const n = pts.length
    const chartLeft = 60
    const chartRight = 20
    const chartTop = 10
    const chartW = 680 - chartLeft - chartRight
    const chartH = 110 - chartTop
    const maxDelay = Math.max(...pts.map((dp) => dp.delay), 1)
    const ceilMax = Math.ceil(maxDelay / 10) * 10 || 10

    const x = useCallback(
        (i: number) => chartLeft + (n > 1 ? (i / (n - 1)) * chartW : chartW / 2),
        [n, chartW, chartLeft],
    )
    const y = useCallback(
        (delay: number) => chartTop + chartH - (delay / ceilMax) * chartH,
        [chartTop, chartH, ceilMax],
    )

    const linePoints = pts.map((dp, i) => `${x(i).toFixed(1)},${y(dp.delay).toFixed(1)}`).join(" ")

    const tickCount = Math.min(5, n)
    const timeTicks: { i: number; label: string }[] = []
    for (let t = 0; t < tickCount; t++) {
        const idx = t === 0 ? 0 : Math.round((t / (tickCount - 1)) * (n - 1))
        const d = new Date(pts[idx].ts)
        timeTicks.push({
            i: idx,
            label: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
        })
    }
    const yTicks = [0, Math.round(ceilMax / 2), ceilMax]

    const handleMouseMove = useCallback(
        (e: React.MouseEvent<HTMLDivElement>) => {
            const rect = containerRef.current?.getBoundingClientRect()
            if (!rect || n === 0) return
            // 鼠标在容器中的像素 X → 映射到 chart X 坐标
            const pxX = e.clientX - rect.left
            const ratioX = pxX / rect.width
            const chartX = ratioX * 680

            if (chartX < chartLeft || chartX > 680 - chartRight) {
                setHoverIdx(null)
                return
            }
            // 找最近的数据点
            let closest = 0
            let minDist = Infinity
            for (let i = 0; i < n; i++) {
                const dist = Math.abs(chartX - x(i))
                if (dist < minDist) {
                    minDist = dist
                    closest = i
                }
            }
            setHoverIdx(closest)
        },
        [n, x, chartLeft, chartRight],
    )

    const handleMouseLeave = useCallback(() => setHoverIdx(null), [])

    const hoverDp = hoverIdx !== null ? pts[hoverIdx] : null
    const tooltipTime = hoverDp
        ? (() => {
              const d = new Date(hoverDp.ts)
              return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`
          })()
        : ""
    const tooltipX = hoverIdx !== null ? x(hoverIdx) : 0

    return (
        <div
            ref={containerRef}
            className="relative w-full"
            style={{ height: "160px" }}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
        >
            <svg
                className="w-full h-full"
                viewBox="0 0 680 160"
                preserveAspectRatio="none"
            >
                {/* 网格线 */}
                {yTicks.map((val) => (
                    <line
                        key={`grid-${val}`}
                        x1={chartLeft}
                        y1={y(val).toFixed(1)}
                        x2={680 - chartRight}
                        y2={y(val).toFixed(1)}
                        stroke="rgb(229,231,235)"
                        strokeWidth="0.5"
                        vectorEffect="non-scaling-stroke"
                    />
                ))}
                {/* 折线 */}
                <polyline
                    points={linePoints}
                    fill="none"
                    stroke="rgb(59,130,246)"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                />
                {/* 悬停竖线 */}
                {hoverIdx !== null && (
                    <line
                        x1={tooltipX.toFixed(1)}
                        y1={chartTop}
                        x2={tooltipX.toFixed(1)}
                        y2={chartTop + chartH}
                        stroke="rgb(107,114,128)"
                        strokeWidth="1"
                        strokeDasharray="3,3"
                        vectorEffect="non-scaling-stroke"
                    />
                )}
                {/* 数据点 */}
                {pts.map((dp, i) => (
                    <circle
                        key={i}
                        cx={x(i).toFixed(1)}
                        cy={y(dp.delay).toFixed(1)}
                        r={hoverIdx === i ? (dp.status === 0 ? 4 : 3) : dp.status === 0 ? 2.5 : 1.5}
                        fill={dp.status === 0 ? "rgb(239,68,68)" : "rgb(59,130,246)"}
                        stroke={hoverIdx === i ? "rgba(59,130,246,0.3)" : "none"}
                        strokeWidth={hoverIdx === i ? "4" : "0"}
                        vectorEffect="non-scaling-stroke"
                    />
                ))}
                {/* 横轴标签 */}
                {timeTicks.map((tk) => (
                    <text
                        key={`tlabel-${tk.i}`}
                        x={x(tk.i).toFixed(1)}
                        y={chartTop + chartH + 16}
                        textAnchor="middle"
                        fill="rgb(107,114,128)"
                        fontSize="10"
                        fontFamily="monospace"
                    >
                        {tk.label}
                    </text>
                ))}
                {/* 横轴线 */}
                <line
                    x1={chartLeft}
                    y1={chartTop + chartH}
                    x2={680 - chartRight}
                    y2={chartTop + chartH}
                    stroke="rgb(209,213,219)"
                    strokeWidth="0.5"
                    vectorEffect="non-scaling-stroke"
                />
                {/* 纵轴标签 */}
                {yTicks.map((val) => (
                    <text
                        key={`ylabel-${val}`}
                        x={chartLeft - 6}
                        y={y(val).toFixed(1)}
                        textAnchor="end"
                        alignmentBaseline="middle"
                        fill="rgb(107,114,128)"
                        fontSize="10"
                        fontFamily="monospace"
                    >
                        {val}ms
                    </text>
                ))}
            </svg>

            {/* Tooltip — 绝对定位覆盖在 SVG 上方 */}
            {hoverDp && (
                <div
                    className="absolute pointer-events-none z-20 rounded-md border bg-white dark:bg-gray-800 shadow-lg px-2.5 py-1.5 text-xs"
                    style={{
                        left: `${((tooltipX / 680) * 100).toFixed(1)}%`,
                        top: "4px",
                        transform: "translateX(-50%)",
                    }}
                >
                    <div className="text-muted-foreground">{tooltipTime}</div>
                    <div className="font-mono font-semibold">
                        延迟: <span className={hoverDp.delay > 200 ? "text-red-500" : "text-green-500"}>{hoverDp.delay.toFixed(1)}ms</span>
                    </div>
                    <div>
                        状态:{" "}
                        <span className={hoverDp.status === 0 ? "text-red-500" : "text-green-500"}>
                            {hoverDp.status === 0 ? "离线" : "在线"}
                        </span>
                    </div>
                </div>
            )}
        </div>
    )
}

export const MonitorHistoryDialog: React.FC<MonitorHistoryDialogProps> = ({
    monitorId,
    monitorType,
}) => {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    const [history, setHistory] = useState<MonitorHistory | null>(null)
    const [loading, setLoading] = useState(false)

    useEffect(() => {
        if (!open) {
            setHistory(null)
            return
        }
        setLoading(true)
        const fetcher =
            monitorType === "web" ? getWebMonitorHistory : getTCPMonitorHistory
        fetcher(monitorId)
            .then(setHistory)
            .catch((e) => toast(t("Error"), { description: e.message }))
            .finally(() => setLoading(false))
    }, [open, monitorId, monitorType])

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <span title={t("ViewHistory")}>
                    <IconButton icon="clock" />
                </span>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[700px]">
                <DialogHeader>
                    <DialogTitle>
                        {t("Monitor")}: {history?.monitor_name || `#${monitorId}`}
                    </DialogTitle>
                    <DialogDescription>
                        {t("ViewHistory")} (24h)
                    </DialogDescription>
                </DialogHeader>
                <ScrollArea className="max-h-[60vh]">
                    {loading ? (
                        <div className="text-center py-8">{t("Loading")}...</div>
                    ) : !history || history.servers.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground">
                            {t("NoResults")}
                        </div>
                    ) : (
                        <div className="space-y-4 px-1">
                            {history.servers.map((srv) => (
                                <div
                                    key={srv.server_id}
                                    className="rounded-lg border p-4"
                                >
                                    <div className="flex items-center justify-between mb-3">
                                        <h4 className="font-semibold text-sm">
                                            {srv.server_name}
                                        </h4>
                                        <span
                                            className={`text-xs px-2 py-1 rounded-full ${
                                                srv.stats.up_percent >= 95
                                                    ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                                                    : srv.stats.up_percent >= 70
                                                      ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400"
                                                      : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                                            }`}
                                        >
                                            {srv.stats.up_percent.toFixed(1)}%
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-3 gap-3 text-sm mb-3">
                                        <div>
                                            <span className="text-muted-foreground">
                                                {t("AverageLatency")}:
                                            </span>{" "}
                                            {srv.stats.avg_latency.toFixed(1)}ms
                                        </div>
                                        <div>
                                            <span className="text-muted-foreground">
                                                {t("Success")}:
                                            </span>{" "}
                                            <span className="text-green-600 dark:text-green-400">
                                                {srv.stats.total_up}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="text-muted-foreground">
                                                {t("Failure")}:
                                            </span>{" "}
                                            <span className="text-red-600 dark:text-red-400">
                                                {srv.stats.total_down}
                                            </span>
                                        </div>
                                    </div>
                                    {srv.stats.data_points && srv.stats.data_points.length > 0 && (
                                        <MonitorChart dataPoints={srv.stats.data_points} />
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </ScrollArea>
            </DialogContent>
        </Dialog>
    )
}
