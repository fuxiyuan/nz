import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Globe, GitBranch, Activity, Server, Wifi } from "lucide-react";

import ErrorPage from "./ErrorPage";
import {
    fetchWebMonitors,
    fetchTCPMonitors,
} from "@/lib/nezha-api";

export default function Monitor() {
    const { t } = useTranslation();

    const {
        data: webData,
        isLoading: webLoading,
        error: webError,
    } = useQuery({
        queryKey: ["web-monitors"],
        queryFn: () => fetchWebMonitors(),
        refetchInterval: 30000,
    });

    const {
        data: tcpData,
        isLoading: tcpLoading,
        error: tcpError,
    } = useQuery({
        queryKey: ["tcp-monitors"],
        queryFn: () => fetchTCPMonitors(),
        refetchInterval: 30000,
    });

    if (webError || tcpError) {
        return (
            <ErrorPage
                code={(webError || tcpError) ? 403 : 500}
                message={t(
                    webError
                        ? "monitor.fetchError"
                        : "monitor.fetchError",
                )}
            />
        );
    }

    const webMonitors = webData?.data || [];
    const tcpMonitors = tcpData?.data || [];
    const isLoading = webLoading || tcpLoading;

    return (
        <div className="flex flex-col gap-6">
            <div className="flex items-center gap-3">
                <Activity className="h-6 w-6" />
                <h2 className="text-2xl font-bold">{t("monitor.title")}</h2>
            </div>

            {isLoading ? (
                <div className="flex flex-col items-center justify-center py-16 gap-4">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
                    <p className="text-sm text-muted-foreground">
                        {t("Loading")}...
                    </p>
                </div>
            ) : (
                <>
                    {/* Web Monitors */}
                    {webMonitors.length > 0 && (
                        <div>
                            <div className="flex items-center gap-2 mb-3">
                                <Globe className="h-4 w-4 text-muted-foreground" />
                                <h4 className="font-semibold text-lg">
                                    {t("monitor.webMonitor")} ({webMonitors.length})
                                </h4>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                {webMonitors.map((m) => (
                                    <a
                                        key={m.id}
                                        href={`${import.meta.env.BASE_URL}dashboard/web-monitor`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="rounded-xl border bg-card text-card-foreground hover:shadow-md transition-shadow p-4"
                                    >
                                        <div className="flex items-center justify-between mb-2">
                                            <div className="flex items-center gap-2">
                                                <Server className="h-4 w-4 text-blue-500" />
                                                <span className="font-medium text-sm">
                                                    {m.name}
                                                </span>
                                            </div>
                                            <span
                                                className={`text-xs px-2 py-0.5 rounded-full ${
                                                    m.enabled
                                                        ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                                                        : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400"
                                                }`}
                                            >
                                                {m.enabled ? t("Enabled") : t("Disabled")}
                                            </span>
                                        </div>
                                        <div className="space-y-1 text-xs text-muted-foreground">
                                            <div className="truncate font-mono">
                                                {m.method} {m.url}
                                            </div>
                                            <div className="flex gap-4">
                                                <span>
                                                    {t("Interval")}: {m.interval}s
                                                </span>
                                                <span>
                                                    {t("Timeout")}: {m.timeout}s
                                                </span>
                                            </div>
                                        </div>
                                    </a>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* TCP Monitors */}
                    {tcpMonitors.length > 0 && (
                        <div>
                            <div className="flex items-center gap-2 mb-3">
                                <GitBranch className="h-4 w-4 text-muted-foreground" />
                                <h4 className="font-semibold text-lg">
                                    {t("monitor.tcpMonitor")} ({tcpMonitors.length})
                                </h4>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                {tcpMonitors.map((m) => (
                                    <a
                                        key={m.id}
                                        href={`${import.meta.env.BASE_URL}dashboard/tcp-monitor`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="rounded-xl border bg-card text-card-foreground hover:shadow-md transition-shadow p-4"
                                    >
                                        <div className="flex items-center justify-between mb-2">
                                            <div className="flex items-center gap-2">
                                                <Wifi className="h-4 w-4 text-green-500" />
                                                <span className="font-medium text-sm">
                                                    {m.name}
                                                </span>
                                            </div>
                                            <span
                                                className={`text-xs px-2 py-0.5 rounded-full ${
                                                    m.enabled
                                                        ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                                                        : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400"
                                                }`}
                                            >
                                                {m.enabled ? t("Enabled") : t("Disabled")}
                                            </span>
                                        </div>
                                        <div className="space-y-1 text-xs text-muted-foreground">
                                            <div className="truncate font-mono">
                                                {m.host}:{m.port || "-"}
                                                {m.enable_ping && " + ICMP"}
                                            </div>
                                            <div className="flex gap-4">
                                                <span>
                                                    {t("Interval")}: {m.interval}s
                                                </span>
                                                <span>
                                                    {t("Timeout")}: {m.timeout}s
                                                </span>
                                            </div>
                                        </div>
                                    </a>
                                ))}
                            </div>
                        </div>
                    )}

                    {webMonitors.length === 0 && tcpMonitors.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-16 gap-2">
                            <Activity className="h-10 w-10 text-muted-foreground/50" />
                            <p className="text-muted-foreground">
                                {t("monitor.noMonitors")}
                            </p>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
