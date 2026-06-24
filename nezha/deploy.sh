#!/bin/bash

# 哪吒监控后端部署脚本
# 使用方法: bash deploy.sh [install|uninstall|start|stop|restart|status]

set -e

# 配置变量
# 获取脚本所在目录作为安装目录
INSTALL_DIR="$(cd "$(dirname "$0")" && pwd)"
DATA_DIR="${INSTALL_DIR}/data"
BINARY_NAME="app"
SERVICE_NAME="nezha"
PORT=8008

# 颜色输出
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# 日志函数
log_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

log_warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# 检查是否为 root 用户
check_root() {
    if [ "$EUID" -ne 0 ]; then
        log_error "请使用 root 用户或 sudo 运行此脚本"
        exit 1
    fi
}

# 创建目录结构
create_dirs() {
    log_info "创建目录结构..."
    mkdir -p "${INSTALL_DIR}"
    mkdir -p "${DATA_DIR}"
    mkdir -p "${INSTALL_DIR}/logs"
}

# 生成随机密钥
generate_secret() {
    openssl rand -hex 32
}

# 生成配置文件
generate_config() {
    log_info "生成配置文件..."

    AGENT_SECRET_KEY=$(generate_secret)
    JWT_SECRET_KEY=$(generate_secret)

    cat > "${DATA_DIR}/config.yaml" << EOF
# 哪吒监控配置文件
# 生成时间: $(date '+%Y-%m-%d %H:%M:%S')

# 基础配置
listen_port: ${PORT}
location: Asia/Shanghai
language: zh_CN

# 安全配置
agent_secret_key: ${AGENT_SECRET_KEY}
jwt_secret_key: ${JWT_SECRET_KEY}
jwt_timeout: 1

# 前端模板
admin_template: admin-dist
user_template: user-dist

# 可选配置
debug: false
avg_ping_count: 2
cover: 1
site_name: "哪吒监控"
EOF

    log_info "配置文件已生成: ${DATA_DIR}/config.yaml"
    log_info "Agent 密钥: ${AGENT_SECRET_KEY}"
    log_info "JWT 密钥: ${JWT_SECRET_KEY}"
}

# 创建 systemd 服务
create_service() {
    log_info "创建 systemd 服务..."

    cat > "/etc/systemd/system/${SERVICE_NAME}.service" << EOF
[Unit]
Description=Nezha Dashboard
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=${INSTALL_DIR}
ExecStart=${INSTALL_DIR}/${BINARY_NAME} -c ${DATA_DIR}/config.yaml -db ${DATA_DIR}/sqlite.db
Restart=always
RestartSec=5
StandardOutput=append:${INSTALL_DIR}/logs/nezha.log
StandardError=append:${INSTALL_DIR}/logs/nezha-error.log

[Install]
WantedBy=multi-user.target
EOF

    systemctl daemon-reload
    log_info "systemd 服务已创建"
}

# 配置防火墙
configure_firewall() {
    log_info "配置防火墙..."

    if command -v firewall-cmd &> /dev/null; then
        firewall-cmd --permanent --add-port=${PORT}/tcp
        firewall-cmd --reload
        log_info "firewalld 防火墙已配置"
    elif command -v iptables &> /dev/null; then
        iptables -A INPUT -p tcp --dport ${PORT} -j ACCEPT
        service iptables save 2>/dev/null || iptables-save > /etc/iptables.rules
        log_info "iptables 防火墙已配置"
    else
        log_warn "未找到防火墙配置工具，请手动开放 ${PORT} 端口"
    fi
}

# 安装
install() {
    log_info "开始安装哪吒监控..."

    check_root
    create_dirs
    generate_config
    create_service
    configure_firewall

    log_info "安装完成！"
    log_info "请将编译好的 ${BINARY_NAME} 文件复制到 ${INSTALL_DIR}/ 目录"
    log_info "然后运行: bash $0 start"
}

# 卸载
uninstall() {
    log_info "开始卸载哪吒监控..."

    check_root

    # 停止服务
    systemctl stop ${SERVICE_NAME} 2>/dev/null || true
    systemctl disable ${SERVICE_NAME} 2>/dev/null || true

    # 删除服务文件
    rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
    systemctl daemon-reload

    # 询问是否删除数据
    read -p "是否删除数据目录 ${DATA_DIR}? (y/N): " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        rm -rf "${INSTALL_DIR}"
        log_info "数据目录已删除"
    else
        log_info "数据目录保留: ${INSTALL_DIR}"
    fi

    log_info "卸载完成！"
}

# 启动
start() {
    log_info "启动哪吒监控..."

    if [ ! -f "${INSTALL_DIR}/${BINARY_NAME}" ]; then
        log_error "未找到可执行文件: ${INSTALL_DIR}/${BINARY_NAME}"
        log_info "请先编译或复制可执行文件到 ${INSTALL_DIR}/ 目录"
        exit 1
    fi

    if [ ! -f "${DATA_DIR}/config.yaml" ]; then
        log_error "未找到配置文件: ${DATA_DIR}/config.yaml"
        log_info "请先运行: bash $0 install"
        exit 1
    fi

    systemctl start ${SERVICE_NAME}
    systemctl enable ${SERVICE_NAME}

    sleep 2
    if systemctl is-active --quiet ${SERVICE_NAME}; then
        log_info "哪吒监控启动成功！"
        log_info "访问地址: http://localhost:${PORT}"
        log_info "默认用户名: admin"
        log_info "默认密码: admin"
    else
        log_error "哪吒监控启动失败，请查看日志:"
        log_info "journalctl -u ${SERVICE_NAME} -f"
        exit 1
    fi
}

# 停止
stop() {
    log_info "停止哪吒监控..."
    systemctl stop ${SERVICE_NAME}
    log_info "哪吒监控已停止"
}

# 重启
restart() {
    log_info "重启哪吒监控..."
    systemctl restart ${SERVICE_NAME}
    sleep 2
    if systemctl is-active --quiet ${SERVICE_NAME}; then
        log_info "哪吒监控重启成功！"
    else
        log_error "哪吒监控重启失败"
        exit 1
    fi
}

# 状态
status() {
    systemctl status ${SERVICE_NAME}
}

# 日志
logs() {
    journalctl -u ${SERVICE_NAME} -f
}

# 显示交互式菜单
show_menu() {
    clear
    cat << EOF
========================================
       哪吒监控部署管理脚本
========================================

  1. 安装哪吒监控
  2. 启动服务
  3. 停止服务
  4. 重启服务
  5. 查看服务状态
  6. 查看服务日志
  7. 卸载哪吒监控
  0. 退出

========================================
当前安装目录: ${INSTALL_DIR}
========================================

EOF
    read -p "请选择操作 [0-7]: " choice
    echo

    case $choice in
        1)
            install
            ;;
        2)
            start
            ;;
        3)
            stop
            ;;
        4)
            restart
            ;;
        5)
            status
            ;;
        6)
            logs
            ;;
        7)
            uninstall
            ;;
        0)
            log_info "退出脚本"
            exit 0
            ;;
        *)
            log_error "无效的选择: $choice"
            sleep 2
            show_menu
            ;;
    esac

    # 操作完成后返回菜单
    echo
    read -p "按回车键继续..." -r
    show_menu
}

# 显示帮助
show_help() {
    cat << EOF
哪吒监控部署脚本

使用方法:
    bash $0 [命令]

命令:
    install     安装哪吒监控（生成配置文件和服务）
    uninstall   卸载哪吒监控
    start       启动服务
    stop        停止服务
    restart     重启服务
    status      查看服务状态
    logs        查看服务日志
    menu        显示交互式菜单
    help        显示此帮助信息

交互式模式:
    不带参数运行脚本将显示交互式菜单

示例:
    # 交互式模式
    bash $0

    # 命令行模式
    bash $0 install
    bash $0 start
    bash $0 status
    bash $0 logs
EOF
}

# 主函数
main() {
    # 如果没有参数，显示交互式菜单
    if [ $# -eq 0 ]; then
        show_menu
        return
    fi

    case "${1:-help}" in
        install)
            install
            ;;
        uninstall)
            uninstall
            ;;
        start)
            start
            ;;
        stop)
            stop
            ;;
        restart)
            restart
            ;;
        status)
            status
            ;;
        logs)
            logs
            ;;
        menu)
            show_menu
            ;;
        help|--help|-h)
            show_help
            ;;
        *)
            log_error "未知命令: $1"
            show_help
            exit 1
            ;;
    esac
}

# 执行主函数
main "$@"