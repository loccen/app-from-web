const fs = require('fs').promises;
const path = require('path');
const { spawn } = require('child_process');
const archiver = require('archiver');
const sharp = require('sharp');
const sizeFiller = require('./utils/size-filler');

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
        onProgress
    } = options;
    
    const workDir = path.join(__dirname, '../builds', jobId);
    
    try {
        // 1. 创建工作目录
        onProgress(15, '创建工作目录...');
        await fs.mkdir(workDir, { recursive: true });
        
        // 2. 复制Android模板项目
        onProgress(25, '复制Android项目模板...');
        const templateDir = path.join(__dirname, '../android-template');
        await copyDirectory(templateDir, workDir);
        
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
            packageName: generatePackageName(appName)
        });
        
        // 6. 调整APK大小
        onProgress(65, '调整APK大小...');
        await sizeFiller.fillToSize(workDir, minSize, maxSize);
        
        // 7. 构建APK (使用Gradle)
        onProgress(75, '开始编译APK...');
        const apkPath = await buildWithGradle(workDir, onProgress);
        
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
    const { appId, appName, websiteUrl, packageName } = config;
    
    // 1. 修改 strings.xml
    const stringsPath = path.join(workDir, 'app', 'src', 'main', 'res', 'values', 'strings.xml');
    let stringsContent = await fs.readFile(stringsPath, 'utf-8');
    stringsContent = stringsContent.replace('{{APP_NAME}}', appName);
    await fs.writeFile(stringsPath, stringsContent);
    
    // 2. 修改 build.gradle
    const buildGradlePath = path.join(workDir, 'app', 'build.gradle');
    let buildGradleContent = await fs.readFile(buildGradlePath, 'utf-8');
    buildGradleContent = buildGradleContent.replace('{{PACKAGE_NAME}}', packageName);
    await fs.writeFile(buildGradlePath, buildGradleContent);
    
    // 3. 修改 MainActivity.java (配置URL和appId)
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
    
    await fs.writeFile(mainActivityPath, javaContent);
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
 */
async function buildWithGradle(workDir, onProgress) {
    return new Promise((resolve, reject) => {
        // 注意: 这里需要安装 Android SDK 和 Gradle
        // 在实际生产环境中，应该使用Docker容器
        
        // 暂时创建一个模拟APK文件用于演示
        // 实际应该执行: gradlew assembleRelease
        
        setTimeout(async () => {
            try {
                onProgress(85, '正在打包APK...');
                
                // 创建一个模拟的APK文件
                const apkDir = path.join(workDir, 'app', 'build', 'outputs', 'apk', 'release');
                await fs.mkdir(apkDir, { recursive: true });
                
                const apkPath = path.join(apkDir, 'app-release.apk');
                
                // 创建一个ZIP文件模拟APK (APK实际上就是ZIP格式)
                await createMockAPK(apkPath, workDir);
                
                onProgress(90, 'APK打包完成');
                resolve(apkPath);
            } catch (error) {
                reject(error);
            }
        }, 3000);
        
        /* 实际的Gradle构建代码:
        const isWindows = process.platform === 'win32';
        const gradlewCmd = isWindows ? 'gradlew.bat' : './gradlew';
        
        const gradle = spawn(gradlewCmd, ['assembleRelease'], {
            cwd: workDir,
            shell: true
        });
        
        gradle.stdout.on('data', (data) => {
            console.log(`Gradle: ${data}`);
        });
        
        gradle.stderr.on('data', (data) => {
            console.error(`Gradle Error: ${data}`);
        });
        
        gradle.on('close', (code) => {
            if (code === 0) {
                const apkPath = path.join(workDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
                resolve(apkPath);
            } else {
                reject(new Error(`Gradle build failed with code ${code}`));
            }
        });
        */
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
