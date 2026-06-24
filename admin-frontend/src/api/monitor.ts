import { FetcherMethod, fetcher } from "./api"

// ===================== Web Monitor =====================

export interface WebMonitor {
    id: number
    name: string
    url: string
    method: string
    headers: Record<string, string>
    body: string
    interval: number
    timeout: number
    enabled: boolean
    cover: number
    servers: number[]
    group_ids: number[]
    tags: string[]
    notification_group_id: number
    enable_trigger_task: boolean
    fail_trigger_tasks: number[]
    recover_trigger_tasks: number[]
    created_at: string
    updated_at: string
    // 实时状态
    status: string  // online | offline
    latency: number  // 最新延迟(ms)
    last_checked_at: string | null  // 最后检测时间
}

export interface WebMonitorForm {
    name: string
    url: string
    method: string
    headers: Record<string, string>
    body?: string
    interval: number
    timeout: number
    enabled: boolean
    servers: number[]
    group_ids: number[]
    tags: string[]
    notification_group_id: number
    enable_trigger_task: boolean
    fail_trigger_tasks: number[]
    recover_trigger_tasks: number[]
}

export const getWebMonitors = async (groupId?: number): Promise<WebMonitor[]> => {
    const url = groupId ? `/api/v1/web-monitor?group_id=${groupId}` : "/api/v1/web-monitor"
    return fetcher<WebMonitor[]>(FetcherMethod.GET, url)
}

export const createWebMonitor = async (data: WebMonitorForm): Promise<number> => {
    return fetcher<number>(FetcherMethod.POST, "/api/v1/web-monitor", data)
}

export const updateWebMonitor = async (id: number, data: WebMonitorForm): Promise<void> => {
    return fetcher<void>(FetcherMethod.PATCH, `/api/v1/web-monitor/${id}`, data)
}

export const deleteWebMonitor = async (ids: number[]): Promise<void> => {
    return fetcher<void>(FetcherMethod.POST, "/api/v1/batch-delete/web-monitor", ids)
}

export const getWebMonitorHistory = async (id: number): Promise<MonitorHistory> => {
    return fetcher<MonitorHistory>(FetcherMethod.GET, `/api/v1/web-monitor/${id}/history`)
}

// ===================== TCP Monitor =====================

export interface TCPMonitor {
    id: number
    name: string
    host: string
    port: number
    enable_ping: boolean
    interval: number
    timeout: number
    enabled: boolean
    cover: number
    servers: number[]
    group_ids: number[]
    tags: string[]
    notification_group_id: number
    enable_trigger_task: boolean
    fail_trigger_tasks: number[]
    recover_trigger_tasks: number[]
    created_at: string
    updated_at: string
    // 实时状态
    status: string  // online | offline | decommissioned
    latency: number  // 最新延迟(ms)
    decommissioned: boolean
    last_checked_at: string | null  // 最后检测时间
}

export interface TCPMonitorForm {
    name: string
    host: string
    port: number
    enable_ping: boolean
    interval: number
    timeout: number
    enabled: boolean
    servers: number[]
    group_ids: number[]
    tags: string[]
    notification_group_id: number
    enable_trigger_task: boolean
    fail_trigger_tasks: number[]
    recover_trigger_tasks: number[]
}

export const getTCPMonitors = async (groupId?: number): Promise<TCPMonitor[]> => {
    const url = groupId ? `/api/v1/tcp-monitor?group_id=${groupId}` : "/api/v1/tcp-monitor"
    return fetcher<TCPMonitor[]>(FetcherMethod.GET, url)
}

export const createTCPMonitor = async (data: TCPMonitorForm): Promise<number> => {
    return fetcher<number>(FetcherMethod.POST, "/api/v1/tcp-monitor", data)
}

export const updateTCPMonitor = async (id: number, data: TCPMonitorForm): Promise<void> => {
    return fetcher<void>(FetcherMethod.PATCH, `/api/v1/tcp-monitor/${id}`, data)
}

export const deleteTCPMonitor = async (ids: number[]): Promise<void> => {
    return fetcher<void>(FetcherMethod.POST, "/api/v1/batch-delete/tcp-monitor", ids)
}

export const getTCPMonitorHistory = async (id: number): Promise<MonitorHistory> => {
    return fetcher<MonitorHistory>(FetcherMethod.GET, `/api/v1/tcp-monitor/${id}/history`)
}

// ===================== TCP Monitor Decommission =====================

export const decommissionTCPMonitor = async (id: number): Promise<void> => {
    return fetcher<void>(FetcherMethod.POST, `/api/v1/tcp-monitor/${id}/decommission`)
}

export const recommissionTCPMonitor = async (id: number): Promise<void> => {
    return fetcher<void>(FetcherMethod.POST, `/api/v1/tcp-monitor/${id}/recommission`)
}

export const batchDecommissionTCPMonitor = async (ids: number[]): Promise<void> => {
    return fetcher<void>(FetcherMethod.POST, "/api/v1/batch-decommission/tcp-monitor", ids)
}

export const batchRecommissionTCPMonitor = async (ids: number[]): Promise<void> => {
    return fetcher<void>(FetcherMethod.POST, "/api/v1/batch-recommission/tcp-monitor", ids)
}

// ===================== Batch Import =====================

export const batchImportWebMonitor = async (file: File): Promise<{ created: number }> => {
    const formData = new FormData()
    formData.append("file", file)
    const res = await fetch("/api/v1/web-monitor/batch-import", {
        method: "POST",
        body: formData,
        headers: {
            ...getAuthHeaders(),
        },
    })
    if (!res.ok) {
        throw new Error(await res.text())
    }
    return res.json()
}

export const batchImportTCPMonitor = async (file: File): Promise<{ created: number }> => {
    const formData = new FormData()
    formData.append("file", file)
    const res = await fetch("/api/v1/tcp-monitor/batch-import", {
        method: "POST",
        body: formData,
        headers: {
            ...getAuthHeaders(),
        },
    })
    if (!res.ok) {
        throw new Error(await res.text())
    }
    return res.json()
}

function getAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = {}
    const token = localStorage.getItem("token") || sessionStorage.getItem("token") || ""
    if (token) {
        headers["Authorization"] = `Bearer ${token}`
    }
    // Cookie 登录需要 CSRF token
    const csrf = readCookie("nz-csrf")
    if (csrf) {
        headers["X-CSRF-Token"] = csrf
    }
    return headers
}

function readCookie(name: string): string {
    const prefix = name + "="
    for (const part of document.cookie.split(";")) {
        const c = part.trim()
        if (c.startsWith(prefix)) return c.slice(prefix.length)
    }
    return ""
}

// ===================== History =====================

export interface MonitorHistory {
    monitor_id: number
    monitor_name: string
    monitor_type: string
    servers: MonitorServerStats[]
}

export interface MonitorServerStats {
    server_id: number
    server_name: string
    stats: MonitorHistorySummary
}

export interface MonitorHistorySummary {
    avg_latency: number
    up_percent: number
    total_up: number
    total_down: number
    data_points: MonitorDataPoint[]
}

export interface MonitorDataPoint {
    ts: number
    delay: number
    status: number
}
