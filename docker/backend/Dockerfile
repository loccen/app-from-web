# 后端服务Dockerfile
FROM node:18-alpine

# 安装Docker CLI (用于调用Android构建容器)
RUN apk add --no-cache docker-cli

# 创建应用目录
WORKDIR /app

# 复制package文件
COPY backend/package*.json ./

# 安装依赖
RUN npm install --production

# 复制后端代码
COPY backend/ ./

# 创建必要的目录
RUN mkdir -p /app/builds /app/uploads

# 暴露端口
EXPOSE 3000

# 启动命令
CMD ["node", "server.js"]

