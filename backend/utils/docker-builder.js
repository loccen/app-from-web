const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs').promises;
const keystoreManager = require('./keystore-manager');

// Docker镜像名称
const DOCKER_IMAGE = 'webtoapp-android-builder';

/**
 * 检查Docker是否可用
 */
async function checkDockerAvailable() {
    return new Promise((resolve) => {
        const docker = spawn('docker', ['--version'], { shell: true });
        docker.on('close', (code) => {
            resolve(code === 0);
        });
        docker.on('error', () => {
            resolve(false);
        });
    });
}

/**
 * 检查Docker镜像是否存在
 */
async function checkImageExists() {
    return new Promise((resolve) => {
        const docker = spawn('docker', ['images', '-q', DOCKER_IMAGE], { shell: true });
        let output = '';
        docker.stdout.on('data', (data) => {
            output += data.toString();
        });
        docker.on('close', () => {
            resolve(output.trim().length > 0);
        });
        docker.on('error', () => {
            resolve(false);
        });
    });
}

/**
 * 构建Docker镜像
 */
async function buildDockerImage(onProgress) {
    return new Promise((resolve, reject) => {
        const dockerDir = path.join(__dirname, '../../docker/android-builder');
        
        onProgress && onProgress(0, '正在构建Docker镜像...');
        
        const docker = spawn('docker', ['build', '-t', DOCKER_IMAGE, '.'], {
            cwd: dockerDir,
            shell: true
        });
        
        let output = '';
        docker.stdout.on('data', (data) => {
            output += data.toString();
            console.log(`Docker Build: ${data}`);
        });
        
        docker.stderr.on('data', (data) => {
            output += data.toString();
            console.log(`Docker Build: ${data}`);
        });
        
        docker.on('close', (code) => {
            if (code === 0) {
                resolve(true);
            } else {
                reject(new Error(`Docker镜像构建失败: ${output}`));
            }
        });
        
        docker.on('error', (err) => {
            reject(new Error(`Docker命令执行失败: ${err.message}`));
        });
    });
}

/**
 * 使用Docker构建APK
 * @param {string} workDir - 工作目录
 * @param {function} onProgress - 进度回调
 * @param {string} packageName - 包名（用于签名持久化）
 */
async function buildAPKWithDocker(workDir, onProgress, packageName) {
    // 确保工作目录是绝对路径
    const absoluteWorkDir = path.resolve(workDir);

    // 输出目录
    const outputDir = path.join(absoluteWorkDir, 'app', 'build', 'outputs', 'apk', 'release');
    await fs.mkdir(outputDir, { recursive: true });

    // 获取或创建签名
    let keystoreInfo = null;
    if (packageName) {
        keystoreInfo = await keystoreManager.getOrCreateKeystore(packageName);
    }

    return new Promise((resolve, reject) => {
        onProgress && onProgress(75, '正在Docker容器中编译APK...');

        // Docker运行参数 - 后端在宿主机运行，直接使用宿主机路径
        const dockerArgs = [
            'run',
            '--rm',
            '-v', `${absoluteWorkDir}:/workspace`,
            '-e', 'PROJECT_DIR=/workspace',
            '-e', 'OUTPUT_DIR=/workspace/app/build/outputs/apk/release'
        ];

        // 如果有持久化签名，挂载签名目录并设置环境变量
        if (keystoreInfo) {
            const keystoresDir = keystoreManager.getKeystoresDir();
            dockerArgs.push('-v', `${keystoresDir}:/keystores`);

            // 计算容器内的 keystore 路径
            const keystoreFilename = path.basename(keystoreInfo.keystorePath);
            dockerArgs.push('-e', `KEYSTORE_PATH=/keystores/${keystoreFilename}`);
            dockerArgs.push('-e', `KEYSTORE_PASSWORD=${keystoreInfo.keystorePassword}`);
            dockerArgs.push('-e', `KEY_ALIAS=${keystoreInfo.keyAlias}`);
            dockerArgs.push('-e', `KEY_PASSWORD=${keystoreInfo.keyPassword}`);
        }

        dockerArgs.push(DOCKER_IMAGE);

        console.log('Docker命令:', 'docker', dockerArgs.join(' '));
        
        const docker = spawn('docker', dockerArgs, { shell: true });
        
        let output = '';
        let lastProgress = 75;
        
        docker.stdout.on('data', (data) => {
            const text = data.toString();
            output += text;
            console.log(`[Docker] ${text.trim()}`);
            
            // 解析构建进度
            if (text.includes('清理之前的构建')) {
                lastProgress = 78;
                onProgress && onProgress(lastProgress, '清理之前的构建...');
            } else if (text.includes('开始编译APK')) {
                lastProgress = 80;
                onProgress && onProgress(lastProgress, '正在编译APK...');
            } else if (text.includes('BUILD SUCCESSFUL')) {
                lastProgress = 92;
                onProgress && onProgress(lastProgress, '编译成功!');
            }
        });
        
        docker.stderr.on('data', (data) => {
            const text = data.toString();
            output += text;
            console.log(`[Docker stderr] ${text.trim()}`);
        });
        
        docker.on('close', async (code) => {
            if (code === 0) {
                // 查找APK文件
                const apkPath = path.join(outputDir, 'app-release.apk');
                const unsignedApkPath = path.join(outputDir, 'app-release-unsigned.apk');
                
                try {
                    // 检查签名版本或未签名版本
                    let finalApkPath;
                    try {
                        await fs.access(apkPath);
                        finalApkPath = apkPath;
                    } catch {
                        await fs.access(unsignedApkPath);
                        // 重命名为app-release.apk
                        await fs.rename(unsignedApkPath, apkPath);
                        finalApkPath = apkPath;
                    }
                    
                    onProgress && onProgress(95, 'APK构建完成!');
                    resolve(finalApkPath);
                } catch (err) {
                    reject(new Error(`APK文件未找到: ${err.message}`));
                }
            } else {
                reject(new Error(`Docker构建失败 (退出码: ${code})\n${output}`));
            }
        });
        
        docker.on('error', (err) => {
            reject(new Error(`Docker命令执行失败: ${err.message}`));
        });
    });
}

module.exports = {
    checkDockerAvailable,
    checkImageExists,
    buildDockerImage,
    buildAPKWithDocker,
    DOCKER_IMAGE
};

