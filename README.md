# 网站转 APK 平台 (Web to APK Builder)

一个可以将任何网站转换为 Android APK 安装包的 Web 平台。用户只需输入网址、上传图标和启动页,即可自动生成 APK,安装后以全屏 WebView 形式展示网站内容。

## ✨ 核心功能

- 🌐 **网站转 App**: 输入 URL 自动生成 APK
- 🎨 **自定义外观**: 上传自定义图标和启动页
- 📊 **大小控制**: 可设置 APK 大小范围
- 🔄 **动态域名**: 支持远程更新访问域名
- 📱 **全屏体验**: 无浏览器元素,如同原生 App

## 🚀 快速开始

### 方式一: Docker 部署 (推荐)

这是生产环境推荐的部署方式，可以真实构建 APK。

```bash
# 1. 克隆项目
git clone <repository-url>
cd app-from-web

# 2. 构建并启动所有服务
docker-compose build
docker-compose up -d

# 3. 访问
# 前端界面: http://localhost
# API 服务: http://localhost:3000
```

### 方式二: 本地开发模式

适合开发调试，使用模拟 APK 生成。

```bash
# 1. 克隆项目
git clone <repository-url>
cd app-from-web

# 2. 安装依赖
cd backend
npm install

# 3. 启动服务 (模拟模式)
BUILD_MODE=mock npm start

# 4. 访问 http://localhost:3000
```

### 环境要求

**Docker 部署:**
- Docker 20.10+
- Docker Compose 2.0+
- 4GB+ 内存
- 10GB+ 磁盘空间

**本地开发:**
- Node.js 14+

## 📂 项目结构

```
app-from-web/
├── web/                    # Web前端
│   ├── index.html         # 主页面
│   ├── style.css          # 样式文件
│   └── app.js             # 前端逻辑
├── backend/               # Node.js后端
│   ├── server.js          # Express服务器
│   ├── builder.js         # APK构建逻辑
│   ├── utils/
│   │   └── size-filler.js # APK大小控制
│   └── config/
│       └── default.json   # 配置文件
├── android-template/      # Android项目模板
│   └── app/
│       └── src/main/
│           ├── java/      # Java源码
│           └── res/       # 资源文件
├── uploads/               # 用户上传文件
└── builds/                # APK构建输出
```

## 🎯 使用方法

### 1. 填写基本信息

- 输入网站主页 URL
- 设置应用名称

### 2. 上传资源

- **应用图标**: 推荐 512x512 PNG
- **启动页**: 推荐 1080x1920 PNG

### 3. 配置 APK 大小

- 调整大小范围滑块(默认 10-15MB)

### 4. 生成 APK

- 点击"生成 APK"按钮
- 等待构建完成(约 30 秒-2 分钟)
- 下载生成的 APK 文件

### 5. 安装使用

- 将 APK 传输到 Android 设备
- 安装 APK
- 打开应用即可访问网站

## ⚙️ 配置说明

### 后端配置 (backend/config/default.json)

```json
{
  "port": 3000, // 服务器端口
  "uploadsDir": "../uploads", // 上传目录
  "buildsDir": "../builds", // 构建输出目录
  "androidTemplateDir": "../android-template",
  "configServerUrl": "http://localhost:3000/api/config",
  "buildTimeout": 600000 // 构建超时时间(毫秒)
}
```

## 🔧 高级功能

### 动态域名更新

生成的 APK 会在启动时从配置服务器获取最新的访问 URL:

```
GET /api/config/{appId}
返回: { "url": "https://new-domain.com" }
```

管理员可以通过更新配置服务器来改变应用访问的网站,无需重新发布 APK。

### APK 大小控制

系统通过在`assets`目录添加占位文件来达到指定大小:

- 基础 APK 约 2-5MB
- 通过添加随机数据文件填充到目标大小
- 确保 APK 在用户设定的范围内

## 📝 API 接口

### 生成 APK

```
POST /api/generate
Content-Type: multipart/form-data

参数:
- websiteUrl: 网站URL
- appName: 应用名称
- icon: 图标文件
- splash: 启动页文件
- minSize: 最小大小(MB)
- maxSize: 最大大小(MB)

返回:
{
  "jobId": "uuid",
  "message": "APK生成任务已启动"
}
```

### 查询构建状态

```
GET /api/status/{jobId}

返回:
{
  "status": "building|completed|failed",
  "progress": 0-100,
  "logs": [...]
}
```

### 下载 APK

```
GET /api/download/{jobId}

返回: APK文件流
```

### 获取应用配置

```
GET /api/config/{appId}

返回:
{
  "url": "https://example.com"
}
```

## ⚠️ 注意事项

1. **网站兼容性**: 部分网站可能有防嵌入策略(X-Frame-Options),无法在 WebView 中正常显示
2. **网络权限**: 生成的 APK 需要网络权限才能访问网站
3. **签名要求**: 正式发布需要使用密钥签名 APK
4. **构建时间**: 首次构建需下载 SDK 依赖，约需 5-10 分钟

## 🔨 Docker 构建说明

### 服务架构

```
┌─────────────┐     ┌─────────────┐     ┌─────────────────────┐
│   Nginx     │────▶│   Backend   │────▶│  Android Builder    │
│  (前端代理) │     │  (Node.js)  │     │  (Docker Container) │
└─────────────┘     └─────────────┘     └─────────────────────┘
```

### 构建模式

| 模式 | 环境变量 | 说明 |
|------|----------|------|
| docker | BUILD_MODE=docker | 使用 Docker 真实构建 APK (默认) |
| mock | BUILD_MODE=mock | 模拟构建，用于开发测试 |

### 单独构建 Android SDK 镜像

```bash
cd docker/android-builder
docker build -t webtoapp-android-builder .
```

### Android Builder 镜像包含

- Ubuntu 22.04
- OpenJDK 17
- Android SDK 33
- Build Tools 33.0.0
- Gradle 7.5

## 🤝 贡献指南

欢迎提交 Issue 和 Pull Request!

## 📄 许可证

MIT License

## 📧 联系方式

如有问题或建议,请联系: [您的邮箱]

---

**让每个网站都能成为应用! 🚀**
