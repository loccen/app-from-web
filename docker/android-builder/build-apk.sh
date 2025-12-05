#!/bin/bash
# APK构建脚本 - 在Docker容器内执行

set -e

# 颜色输出
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

log_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

log_warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# 检查必要的参数
if [ -z "$PROJECT_DIR" ]; then
    log_error "PROJECT_DIR 环境变量未设置"
    exit 1
fi

if [ ! -d "$PROJECT_DIR" ]; then
    log_error "项目目录不存在: $PROJECT_DIR"
    exit 1
fi

log_info "开始构建APK..."
log_info "项目目录: $PROJECT_DIR"

# 进入项目目录
cd "$PROJECT_DIR"

# 检查必要的文件
if [ ! -f "build.gradle" ]; then
    log_error "找不到 build.gradle 文件"
    exit 1
fi

if [ ! -f "app/build.gradle" ]; then
    log_error "找不到 app/build.gradle 文件"
    exit 1
fi

# 检查gradle wrapper是否完整
if [ ! -f "gradle/wrapper/gradle-wrapper.jar" ]; then
    log_info "Gradle wrapper不完整，正在下载..."
    mkdir -p gradle/wrapper

    # 下载gradle-wrapper.jar
    GRADLE_VERSION="7.5"
    WRAPPER_JAR_URL="https://github.com/gradle/gradle/raw/v${GRADLE_VERSION}/gradle/wrapper/gradle-wrapper.jar"

    # 使用curl下载（GitHub raw可能有问题，使用备用方式）
    if command -v gradle &> /dev/null; then
        log_info "使用系统Gradle生成wrapper..."
        gradle wrapper --gradle-version ${GRADLE_VERSION}
    else
        # 直接从Gradle发布的wrapper下载
        log_info "从网络下载gradle-wrapper.jar..."
        curl -L -o gradle/wrapper/gradle-wrapper.jar \
            "https://raw.githubusercontent.com/gradle/gradle/v${GRADLE_VERSION}/gradle/wrapper/gradle-wrapper.jar" 2>/dev/null || \
        wget -O gradle/wrapper/gradle-wrapper.jar \
            "https://raw.githubusercontent.com/gradle/gradle/v${GRADLE_VERSION}/gradle/wrapper/gradle-wrapper.jar" 2>/dev/null || \
        {
            log_warn "无法下载wrapper，尝试使用sdkmanager中的gradle..."
            # 创建临时gradle项目来生成wrapper
            cd /tmp
            mkdir -p temp_gradle && cd temp_gradle
            echo "task wrapper(type: Wrapper) { gradleVersion = '7.5' }" > build.gradle
            ${ANDROID_HOME}/cmdline-tools/latest/bin/sdkmanager --install "cmdline-tools;latest" 2>/dev/null || true
            cd "$PROJECT_DIR"
        }
    fi
fi

# 确保gradlew有执行权限
if [ -f "gradlew" ]; then
    chmod +x gradlew
else
    log_info "创建gradlew脚本..."
    # 如果没有gradlew，尝试用系统gradle生成
    if command -v gradle &> /dev/null; then
        gradle wrapper --gradle-version 7.5
    fi
fi

# 签名配置
# 如果提供了自定义 keystore，使用它；否则生成/使用 debug keystore
if [ -n "$KEYSTORE_PATH" ] && [ -f "$KEYSTORE_PATH" ]; then
    log_info "使用自定义签名: $KEYSTORE_PATH"
    APP_KEYSTORE="$KEYSTORE_PATH"
    APP_KEYSTORE_PASS="${KEYSTORE_PASSWORD:-android}"
    APP_KEY_ALIAS="${KEY_ALIAS:-app_key}"
    APP_KEY_PASS="${KEY_PASSWORD:-android}"
elif [ -n "$KEYSTORE_PATH" ]; then
    # keystore 路径指定了但文件不存在，需要创建
    log_info "创建新的签名证书: $KEYSTORE_PATH"
    mkdir -p "$(dirname "$KEYSTORE_PATH")"
    # 使用统一的密码（PKCS12 不支持不同的 store/key 密码）
    UNIFIED_PASSWORD="${KEYSTORE_PASSWORD:-android}"
    keytool -genkeypair -v \
        -keystore "$KEYSTORE_PATH" \
        -storetype JKS \
        -storepass "$UNIFIED_PASSWORD" \
        -alias "${KEY_ALIAS:-app_key}" \
        -keypass "$UNIFIED_PASSWORD" \
        -keyalg RSA \
        -keysize 2048 \
        -validity 10000 \
        -dname "CN=App Release,O=WebToApp,C=CN" \
        2>&1
    APP_KEYSTORE="$KEYSTORE_PATH"
    APP_KEYSTORE_PASS="$UNIFIED_PASSWORD"
    APP_KEY_ALIAS="${KEY_ALIAS:-app_key}"
    APP_KEY_PASS="$UNIFIED_PASSWORD"
else
    # 使用默认的 debug keystore
    DEBUG_KEYSTORE="$HOME/.android/debug.keystore"
    if [ ! -f "$DEBUG_KEYSTORE" ]; then
        log_info "生成 debug keystore..."
        mkdir -p "$HOME/.android"
        keytool -genkeypair -v \
            -keystore "$DEBUG_KEYSTORE" \
            -storetype JKS \
            -storepass android \
            -alias androiddebugkey \
            -keypass android \
            -keyalg RSA \
            -keysize 2048 \
            -validity 10000 \
            -dname "CN=Android Debug,O=Android,C=US" \
            2>&1
    fi
    APP_KEYSTORE="$DEBUG_KEYSTORE"
    APP_KEYSTORE_PASS="android"
    APP_KEY_ALIAS="androiddebugkey"
    APP_KEY_PASS="android"
fi

# 导出签名配置供 Gradle 使用
export RELEASE_STORE_FILE="$APP_KEYSTORE"
export RELEASE_STORE_PASSWORD="$APP_KEYSTORE_PASS"
export RELEASE_KEY_ALIAS="$APP_KEY_ALIAS"
export RELEASE_KEY_PASSWORD="$APP_KEY_PASS"

log_info "签名配置:"
log_info "  RELEASE_STORE_FILE=$RELEASE_STORE_FILE"
log_info "  RELEASE_KEY_ALIAS=$RELEASE_KEY_ALIAS"
log_info "  Keystore exists: $([ -f "$RELEASE_STORE_FILE" ] && echo 'yes' || echo 'no')"

# 清理之前的构建
log_info "清理之前的构建..."
./gradlew clean 2>&1 || true

# 执行构建
log_info "开始编译APK (Release版本)..."
./gradlew assembleRelease --no-daemon --stacktrace 2>&1

# 检查构建结果 - 优先查找签名后的APK
APK_PATH="$PROJECT_DIR/app/build/outputs/apk/release/app-release.apk"
if [ ! -f "$APK_PATH" ]; then
    # 尝试未签名的APK路径
    APK_PATH="$PROJECT_DIR/app/build/outputs/apk/release/app-release-unsigned.apk"
fi

if [ -f "$APK_PATH" ]; then
    log_info "APK构建成功!"
    log_info "APK路径: $APK_PATH"

    # 显示APK大小
    APK_SIZE=$(du -h "$APK_PATH" | cut -f1)
    log_info "APK大小: $APK_SIZE"

    # 如果设置了输出目录，复制APK
    if [ -n "$OUTPUT_DIR" ]; then
        mkdir -p "$OUTPUT_DIR"
        OUTPUT_APK="$OUTPUT_DIR/app-release.apk"
        # 检查源文件和目标文件是否相同
        if [ "$(realpath "$APK_PATH")" != "$(realpath "$OUTPUT_APK" 2>/dev/null)" ]; then
            cp "$APK_PATH" "$OUTPUT_APK"
            log_info "APK已复制到: $OUTPUT_APK"
        else
            log_info "APK已在输出目录中: $OUTPUT_APK"
        fi
    fi
else
    log_error "APK构建失败，找不到输出文件"
    # 列出release目录内容便于调试
    log_error "Release目录内容:"
    ls -la "$PROJECT_DIR/app/build/outputs/apk/release/" 2>&1 || true
    exit 1
fi

log_info "构建完成!"

