const fs = require('fs').promises;
const path = require('path');
const { spawn } = require('child_process');
const archiver = require('archiver');
const sharp = require('sharp');
const sizeFiller = require('./utils/size-filler');
const dockerBuilder = require('./utils/docker-builder');

// 构建模式: 'docker' | 'mock'
// docker模式需要安装Docker，mock模式生成模拟APK用于演示
const BUILD_MODE = process.env.BUILD_MODE || 'docker';

// 路径配置 - 后端在宿主机运行
const BASE_DIR = path.join(__dirname, '..');
const TEMPLATE_DIR = path.join(BASE_DIR, 'android-template');
const BUILDS_DIR = path.join(BASE_DIR, 'builds');

/**
 * 构建APK的主要逻辑
 */
async function buildAPK(options) {
    const {
        jobId,
        websiteUrl,
        appName,
        iconPath,
        splashPath,
        minSize,
        maxSize,
        packageName: customPackageName,
        versionName,
        versionCode,
        domainApi,
        onProgress
    } = options;

    // 使用用户自定义包名或自动生成
    const packageName = customPackageName || generatePackageName(appName);
    const workDir = path.join(BUILDS_DIR, jobId);

    try {
        // 1. 创建工作目录
        onProgress(15, '创建工作目录...');
        await fs.mkdir(workDir, { recursive: true });

        // 2. 复制Android模板项目
        onProgress(25, '复制Android项目模板...');
        await copyDirectory(TEMPLATE_DIR, workDir);

        // 3. 处理图标
        onProgress(35, '处理应用图标...');
        await processIcon(iconPath, workDir);

        // 4. 处理启动页
        onProgress(45, '处理启动页...');
        await processSplashScreen(splashPath, workDir);

        // 5. 配置应用信息
        onProgress(55, '配置应用信息...');
        await configureApp(workDir, {
            appId: jobId,
            appName,
            websiteUrl,
            packageName,
            versionName: versionName || '1.0.0',
            versionCode: versionCode || 1,
            domainApi: domainApi || ''  // 空字符串表示不使用域名API
        });
        
        // 6. 调整APK大小
        onProgress(65, '调整APK大小...');
        await sizeFiller.fillToSize(workDir, minSize, maxSize);
        
        // 7. 构建APK (使用Gradle)
        onProgress(75, '开始编译APK...');
        const apkPath = await buildWithGradle(workDir, onProgress, packageName);
        
        // 8. 验证APK
        onProgress(95, '验证APK...');
        const apkSize = await getFileSize(apkPath);
        console.log(`APK大小: ${(apkSize / 1024 / 1024).toFixed(2)} MB`);
        
        return {
            apkPath,
            size: apkSize
        };
        
    } catch (error) {
        console.error('Build error:', error);
        throw error;
    }
}

/**
 * 复制目录
 */
async function copyDirectory(src, dest) {
    await fs.mkdir(dest, { recursive: true });
    const entries = await fs.readdir(src, { withFileTypes: true });
    
    for (const entry of entries) {
        const srcPath = path.join(src, entry.name);
        const destPath = path.join(dest, entry.name);
        
        if (entry.isDirectory()) {
            await copyDirectory(srcPath, destPath);
        } else {
            await fs.copyFile(srcPath, destPath);
        }
    }
}

/**
 * 处理应用图标
 */
async function processIcon(iconPath, workDir) {
    const sizes = [
        { size: 48, dir: 'mipmap-mdpi' },
        { size: 72, dir: 'mipmap-hdpi' },
        { size: 96, dir: 'mipmap-xhdpi' },
        { size: 144, dir: 'mipmap-xxhdpi' },
        { size: 192, dir: 'mipmap-xxxhdpi' }
    ];
    
    for (const { size, dir } of sizes) {
        const outputDir = path.join(workDir, 'app', 'src', 'main', 'res', dir);
        await fs.mkdir(outputDir, { recursive: true });
        
        const outputPath = path.join(outputDir, 'ic_launcher.png');
        await sharp(iconPath)
            .resize(size, size)
            .png()
            .toFile(outputPath);
    }
}

/**
 * 处理启动页
 */
async function processSplashScreen(splashPath, workDir) {
    const outputDir = path.join(workDir, 'app', 'src', 'main', 'res', 'drawable');
    await fs.mkdir(outputDir, { recursive: true });
    
    const outputPath = path.join(outputDir, 'splash_image.png');
    await sharp(splashPath)
        .resize(1080, 1920, { fit: 'cover' })
        .png()
        .toFile(outputPath);
}

/**
 * 配置应用信息
 */
async function configureApp(workDir, config) {
    const { appId, appName, websiteUrl, packageName, versionName, versionCode, domainApi } = config;

    // 1. 修改 strings.xml
    const stringsPath = path.join(workDir, 'app', 'src', 'main', 'res', 'values', 'strings.xml');
    let stringsContent = await fs.readFile(stringsPath, 'utf-8');
    stringsContent = stringsContent.replace('{{APP_NAME}}', appName);
    await fs.writeFile(stringsPath, stringsContent);

    // 2. 修改 build.gradle (包名和版本号)
    const buildGradlePath = path.join(workDir, 'app', 'build.gradle');
    let buildGradleContent = await fs.readFile(buildGradlePath, 'utf-8');
    buildGradleContent = buildGradleContent.replace('{{PACKAGE_NAME}}', packageName);
    buildGradleContent = buildGradleContent.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
    buildGradleContent = buildGradleContent.replace(/versionName\s+"[^"]+"/, `versionName "${versionName}"`);
    await fs.writeFile(buildGradlePath, buildGradleContent);

    // 3. 修改 AndroidManifest.xml 中的包名
    const manifestPath = path.join(workDir, 'app', 'src', 'main', 'AndroidManifest.xml');
    let manifestContent = await fs.readFile(manifestPath, 'utf-8');
    manifestContent = manifestContent.replace(/package="com\.webtoapp\.template"/g, `package="${packageName}"`);
    await fs.writeFile(manifestPath, manifestContent);

    // 4. 修改 MainActivity.java (配置URL、appId和domainApi)
    const mainActivityPath = path.join(
        workDir,
        'app',
        'src',
        'main',
        'java',
        ...packageName.split('.'),
        'MainActivity.java'
    );

    // 创建包目录
    await fs.mkdir(path.dirname(mainActivityPath), { recursive: true });

    // 读取模板并替换
    const templatePath = path.join(workDir, 'app', 'src', 'main', 'java', 'com', 'webtoapp', 'template', 'MainActivity.java');
    let javaContent = await fs.readFile(templatePath, 'utf-8');
    javaContent = javaContent.replace(/package com\.webtoapp\.template;/g, `package ${packageName};`);
    javaContent = javaContent.replace('{{APP_ID}}', appId);
    javaContent = javaContent.replace('{{WEBSITE_URL}}', websiteUrl);
    javaContent = javaContent.replace('{{DOMAIN_API}}', domainApi || '');  // 域名API，空字符串表示不使用

    await fs.writeFile(mainActivityPath, javaContent);

    // 复制并修改 SplashActivity
    const splashTemplatePath = path.join(workDir, 'app', 'src', 'main', 'java', 'com', 'webtoapp', 'template', 'SplashActivity.java');
    const splashTargetPath = path.join(
        workDir,
        'app',
        'src',
        'main',
        'java',
        ...packageName.split('.'),
        'SplashActivity.java'
    );

    try {
        let splashContent = await fs.readFile(splashTemplatePath, 'utf-8');
        splashContent = splashContent.replace(/package com\.webtoapp\.template;/g, `package ${packageName};`);
        await fs.writeFile(splashTargetPath, splashContent);
    } catch (err) {
        console.warn('SplashActivity not found in template, skipping...');
    }

    // 删除原始模板目录，避免编译时两个包名冲突
    const templateDir = path.join(workDir, 'app', 'src', 'main', 'java', 'com', 'webtoapp', 'template');
    await fs.rm(templateDir, { recursive: true, force: true });
}

/**
 * 生成包名
 */
function generatePackageName(appName) {
    const safeName = appName.toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .substring(0, 20);
    return `com.webtoapp.${safeName || 'app'}`;
}

/**
 * 使用Gradle构建APK
 * 根据BUILD_MODE环境变量选择构建方式
 * @param {string} packageName - 包名（用于签名持久化）
 */
async function buildWithGradle(workDir, onProgress, packageName) {
    // 检查构建模式
    if (BUILD_MODE === 'docker') {
        return await buildWithDocker(workDir, onProgress, packageName);
    } else {
        return await buildWithMock(workDir, onProgress);
    }
}

/**
 * 使用Docker构建APK (生产模式)
 * @param {string} packageName - 包名（用于签名持久化）
 */
async function buildWithDocker(workDir, onProgress, packageName) {
    // 检查Docker是否可用
    onProgress(76, '检查Docker环境...');
    const dockerAvailable = await dockerBuilder.checkDockerAvailable();

    if (!dockerAvailable) {
        console.warn('Docker不可用,切换到模拟模式');
        return await buildWithMock(workDir, onProgress);
    }

    // 检查镜像是否存在
    onProgress(77, '检查Docker镜像...');
    const imageExists = await dockerBuilder.checkImageExists();

    if (!imageExists) {
        onProgress(78, '首次运行,正在构建Docker镜像(可能需要几分钟)...');
        await dockerBuilder.buildDockerImage(onProgress);
    }

    // 使用Docker构建APK（传递包名用于签名持久化）
    return await dockerBuilder.buildAPKWithDocker(workDir, onProgress, packageName);
}

/**
 * 模拟构建APK (开发/演示模式)
 */
async function buildWithMock(workDir, onProgress) {
    return new Promise((resolve, reject) => {
        setTimeout(async () => {
            try {
                onProgress(85, '正在打包APK (模拟模式)...');

                // 创建一个模拟的APK文件
                const apkDir = path.join(workDir, 'app', 'build', 'outputs', 'apk', 'release');
                await fs.mkdir(apkDir, { recursive: true });

                const apkPath = path.join(apkDir, 'app-release.apk');

                // 创建一个ZIP文件模拟APK (APK实际上就是ZIP格式)
                await createMockAPK(apkPath, workDir);

                onProgress(90, 'APK打包完成 (模拟模式)');
                resolve(apkPath);
            } catch (error) {
                reject(error);
            }
        }, 3000);
    });
}

/**
 * 创建模拟APK (用于演示)
 */
async function createMockAPK(apkPath, workDir) {
    return new Promise((resolve, reject) => {
        const output = require('fs').createWriteStream(apkPath);
        const archive = archiver('zip', { zlib: { level: 9 } });
        
        output.on('close', () => {
            console.log(`Mock APK created: ${archive.pointer()} bytes`);
            resolve();
        });
        
        archive.on('error', (err) => reject(err));
        
        archive.pipe(output);
        
        // 添加一些基本的APK结构文件
        archive.append('Mock APK for demonstration', { name: 'META-INF/MANIFEST.MF' });
        archive.append('Mock APK', { name: 'classes.dex' });
        archive.append('<?xml version="1.0" encoding="utf-8"?><manifest />', { name: 'AndroidManifest.xml' });
        
        archive.finalize();
    });
}

/**
 * 获取文件大小
 */
async function getFileSize(filePath) {
    const stats = await fs.stat(filePath);
    return stats.size;
}

module.exports = {
    buildAPK
};
