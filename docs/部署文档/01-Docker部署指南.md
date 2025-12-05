# Docker 部署指南

本文档介绍如何使用 Docker 部署网站转APK平台。

## 前置要求

- Docker 20.10+
- Docker Compose 2.0+
- 至少 4GB 可用内存
- 至少 10GB 可用磁盘空间

## 快速开始

### 1. 克隆项目

```bash
git clone <repository-url>
cd app-from-web
```

### 2. 构建并启动服务

```bash
# 构建所有Docker镜像 (首次运行需要较长时间)
docker-compose build

# 启动所有服务
docker-compose up -d
```

### 3. 访问服务

- 前端界面: http://localhost
- API 服务: http://localhost:3000

## 服务说明

### android-builder

Android SDK 构建环境，包含:
- OpenJDK 17
- Android SDK 33
- Gradle 7.5
- Build Tools 33.0.0

### backend

Node.js 后端服务，负责:
- 接收用户请求
- 处理图片资源
- 调用 Docker 构建 APK
- 提供下载服务

### web (可选)

Nginx 静态文件服务，用于生产环境部署。

## 环境变量

| 变量名 | 默认值 | 说明 |
|--------|--------|------|
| BUILD_MODE | docker | 构建模式: docker/mock |
| PORT | 3000 | 后端服务端口 |
| NODE_ENV | production | 运行环境 |

## 开发模式

如果只需要开发模式（不使用Docker构建APK）:

```bash
# 设置环境变量
export BUILD_MODE=mock

# 启动后端服务
cd backend
npm install
npm start
```

## 单独构建 Android Builder 镜像

```bash
cd docker/android-builder
docker build -t webtoapp-android-builder .
```

## 常见问题

### Q: 首次构建很慢？

A: 首次构建需要下载 Android SDK 和 Gradle 依赖，约需 10-15 分钟。后续构建会使用缓存。

### Q: 构建失败提示内存不足？

A: 增加 Docker 可用内存至少 4GB，可在 Docker Desktop 设置中调整。

### Q: 如何查看构建日志？

```bash
# 查看后端日志
docker-compose logs -f backend

# 查看特定任务的构建日志
# 日志会实时返回到前端页面
```

## 生产环境部署建议

1. 使用 Nginx 做反向代理
2. 启用 HTTPS
3. 配置持久化存储卷
4. 设置资源限制
5. 配置日志收集

```yaml
# docker-compose.prod.yml 示例
services:
  backend:
    deploy:
      resources:
        limits:
          cpus: '2'
          memory: 4G
```

