import { useRef, useState, useCallback } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { batchImportWebMonitor, batchImportTCPMonitor } from "@/api/monitor"

interface MonitorImportDialogProps {
    monitorType: "web" | "tcp"
    onSuccess: () => void
    trigger?: React.ReactNode
}

export function MonitorImportDialog({ monitorType, onSuccess, trigger }: MonitorImportDialogProps) {
    const { t } = useTranslation()
    const fileInputRef = useRef<HTMLInputElement>(null)
    const [open, setOpen] = useState(false)
    const [file, setFile] = useState<File | null>(null)
    const [importing, setImporting] = useState(false)
    const [dragOver, setDragOver] = useState(false)

    const templateUrl = `/api/v1/${monitorType}-monitor/template`

    const handleTemplateDownload = useCallback(() => {
        const token = localStorage.getItem("token") || sessionStorage.getItem("token") || ""
        // 通过 fetch 下载二进制文件
        fetch(templateUrl, {
            headers: token ? { "Authorization": `Bearer ${token}` } : {},
        })
            .then((res) => {
                if (!res.ok) throw new Error("Download failed")
                return res.blob()
            })
            .then((blob) => {
                const url = URL.createObjectURL(blob)
                const a = document.createElement("a")
                a.href = url
                a.download = `${monitorType}-monitor-template.xlsx`
                document.body.appendChild(a)
                a.click()
                document.body.removeChild(a)
                URL.revokeObjectURL(url)
            })
            .catch(() => {
                toast(t("Error"), { description: t("DownloadFailed") })
            })
    }, [templateUrl, monitorType, t])

    const handleFileSelect = useCallback((selectedFile: File | null) => {
        if (selectedFile) {
            // 检查扩展名
            const ext = selectedFile.name.split(".").pop()?.toLowerCase()
            if (!ext || !["xlsx", "xls", "csv"].includes(ext)) {
                toast(t("Error"), { description: t("SupportedFormats") })
                return
            }
        }
        setFile(selectedFile)
    }, [t])

    const handleDrop = useCallback((e: React.DragEvent) => {
        e.preventDefault()
        setDragOver(false)
        const droppedFile = e.dataTransfer.files?.[0]
        handleFileSelect(droppedFile || null)
    }, [handleFileSelect])

    const handleImport = useCallback(async () => {
        if (!file) return
        setImporting(true)
        try {
            const importFn = monitorType === "web" ? batchImportWebMonitor : batchImportTCPMonitor
            const res = await importFn(file)
            toast(t("ImportSuccess", { count: res.created }))
            onSuccess()
            setOpen(false)
            setFile(null)
        } catch (err: any) {
            toast(t("Error"), { description: err.message })
        } finally {
            setImporting(false)
        }
    }, [file, monitorType, onSuccess, t])

    const handleDialogChange = useCallback((v: boolean) => {
        setOpen(v)
        if (!v) {
            setFile(null)
            setImporting(false)
        }
    }, [])

    return (
        <Dialog open={open} onOpenChange={handleDialogChange}>
            <DialogTrigger asChild>
                {trigger ? trigger : (
                    <Button variant="outline" title={t("ImportTooltip")}>
                        {t("Import")}
                    </Button>
                )}
            </DialogTrigger>
            <DialogContent className="sm:max-w-[480px]">
                <DialogHeader>
                    <DialogTitle>{t("ImportDialogTitle")}</DialogTitle>
                    <DialogDescription>{t("ImportDialogDesc")}</DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2">
                    {/* 步骤1: 下载模板 */}
                    <div className="flex items-center justify-between rounded-lg border p-3">
                        <div>
                            <p className="text-sm font-medium">{t("Step")} 1</p>
                            <p className="text-xs text-muted-foreground">{t("DownloadTemplate")} (.xlsx)</p>
                        </div>
                        <Button variant="secondary" size="sm" onClick={handleTemplateDownload}>
                            {t("DownloadTemplate")}
                        </Button>
                    </div>

                    {/* 步骤2: 上传文件 */}
                    <div className="rounded-lg border p-3">
                        <p className="text-sm font-medium mb-2">{t("Step")} 2: {t("SelectFile")}</p>
                        <div
                            className={`relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 transition-colors cursor-pointer ${
                                dragOver
                                    ? "border-primary bg-primary/5"
                                    : file
                                      ? "border-green-300 bg-green-50"
                                      : "border-muted-foreground/25 hover:border-muted-foreground/50"
                            }`}
                            onClick={() => fileInputRef.current?.click()}
                            onDragOver={(e) => {
                                e.preventDefault()
                                setDragOver(true)
                            }}
                            onDragLeave={() => setDragOver(false)}
                            onDrop={handleDrop}
                        >
                            <input
                                type="file"
                                accept=".xlsx,.xls,.csv"
                                ref={fileInputRef}
                                onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                                className="hidden"
                            />
                            {file ? (
                                <div className="text-center">
                                    <p className="text-sm font-medium text-green-700">
                                        {t("SelectedFile")}: {file.name}
                                    </p>
                                    <p className="text-xs text-muted-foreground mt-1">
                                        {(file.size / 1024).toFixed(1)} KB
                                    </p>
                                </div>
                            ) : (
                                <div className="text-center">
                                    <p className="text-sm text-muted-foreground">{t("ClickOrDragToSelect")}</p>
                                    <p className="text-xs text-muted-foreground mt-1">{t("SupportedFormats")}</p>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* 导入按钮 */}
                    <Button
                        className="w-full"
                        onClick={handleImport}
                        disabled={!file || importing}
                    >
                        {importing ? t("Importing") + "..." : t("StartImport")}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    )
}
