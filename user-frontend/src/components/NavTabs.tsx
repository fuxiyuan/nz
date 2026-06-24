import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Server, Wifi, Globe } from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
    {
        path: "/",
        labelKey: "server",
        icon: Server,
    },
    {
        path: "/tcp-monitor",
        labelKey: "monitor.tcpMonitor",
        icon: Wifi,
    },
    {
        path: "/web-monitor",
        labelKey: "monitor.webMonitor",
        icon: Globe,
    },
];

export function NavTabs() {
    const { t } = useTranslation();
    const location = useLocation();
    const navigate = useNavigate();

    const isActive = (path: string) => {
        if (path === "/") {
            return location.pathname === "/";
        }
        return location.pathname.startsWith(path);
    };

    return (
        <nav className="flex items-center gap-1 sm:gap-1 overflow-x-auto pb-2 -mx-1 px-1">
            {navItems.map((item) => {
                const active = isActive(item.path);
                const Icon = item.icon;
                return (
                    <button
                        key={item.path}
                        onClick={() => navigate(item.path)}
                        className={cn(
                            "flex shrink-0 items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-medium transition-all whitespace-nowrap",
                            active
                                ? "bg-primary text-primary-foreground shadow-sm"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                    >
                        <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        {t(item.labelKey)}
                    </button>
                );
            })}
        </nav>
    );
}
