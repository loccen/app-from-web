# Android SDK Docker镜像 - 用于构建APK
FROM ubuntu:22.04

# 设置环境变量
ENV DEBIAN_FRONTEND=noninteractive
ENV ANDROID_HOME=/opt/android-sdk
ENV ANDROID_SDK_ROOT=/opt/android-sdk
ENV GRADLE_HOME=/opt/gradle
ENV PATH=${PATH}:${ANDROID_HOME}/cmdline-tools/latest/bin:${ANDROID_HOME}/platform-tools:${ANDROID_HOME}/build-tools/33.0.0:${GRADLE_HOME}/bin

# 安装基础依赖
RUN apt-get update && apt-get install -y \
    openjdk-17-jdk \
    wget \
    unzip \
    git \
    curl \
    && rm -rf /var/lib/apt/lists/*

# 设置JAVA_HOME
ENV JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64

# 安装Gradle
ENV GRADLE_VERSION=7.5
RUN cd /tmp && \
    wget -q https://services.gradle.org/distributions/gradle-${GRADLE_VERSION}-bin.zip && \
    unzip -q gradle-${GRADLE_VERSION}-bin.zip && \
    mv gradle-${GRADLE_VERSION} ${GRADLE_HOME} && \
    rm gradle-${GRADLE_VERSION}-bin.zip

# 创建Android SDK目录
RUN mkdir -p ${ANDROID_HOME}/cmdline-tools

# 下载Android命令行工具
RUN cd /tmp && \
    wget -q https://dl.google.com/android/repository/commandlinetools-linux-10406996_latest.zip -O cmdline-tools.zip && \
    unzip -q cmdline-tools.zip && \
    mv cmdline-tools ${ANDROID_HOME}/cmdline-tools/latest && \
    rm cmdline-tools.zip

# 接受所有SDK许可证
RUN yes | ${ANDROID_HOME}/cmdline-tools/latest/bin/sdkmanager --licenses

# 安装必要的SDK组件
RUN ${ANDROID_HOME}/cmdline-tools/latest/bin/sdkmanager \
    "platforms;android-33" \
    "build-tools;33.0.0" \
    "platform-tools"

# 创建工作目录
WORKDIR /workspace

# 创建gradle缓存目录以提高构建速度
RUN mkdir -p /root/.gradle

# 预热Gradle (下载常用依赖)
RUN mkdir -p /tmp/gradle-warmup && \
    cd /tmp/gradle-warmup && \
    echo "plugins { id 'com.android.application' version '7.4.2' apply false }" > settings.gradle && \
    echo "" > build.gradle && \
    gradle --version && \
    rm -rf /tmp/gradle-warmup

# 复制构建入口脚本
COPY build-apk.sh /build-apk.sh
RUN chmod +x /build-apk.sh

# 默认入口
ENTRYPOINT ["/build-apk.sh"]

