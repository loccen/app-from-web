const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs').promises;
const { v4: uuidv4 } = require('uuid');
const config = require('./config/default.json');
const builder = require('./builder');

const app = express();
const PORT = config.port || 3000;

// 中间件
app.use(express.json());
app.use(express.static(path.join(__dirname, '../web')));

// 确保必要的目录存在
async function ensureDirectories() {
    const dirs = [
        path.join(__dirname, config.uploadsDir),
        path.join(__dirname, config.buildsDir)
    ];
    
    for (const dir of dirs) {
        try {
            await fs.mkdir(dir, { recursive: true });
        } catch (error) {
            console.error(`Error creating directory ${dir}:`, error);
        }
    }
}

// 配置文件上传
const storage = multer.diskStorage({
    destination: async (req, file, cb) => {
        const uploadDir = path.join(__dirname, config.uploadsDir);
        await fs.mkdir(uploadDir, { recursive: true });
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueName = `${Date.now()}-${file.originalname}`;
        cb(null, uniqueName);
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB限制
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('只允许上传图片文件'));
        }
    }
});

// 存储构建任务状态
const buildJobs = new Map();

// ========== API路由 ==========

// 生成APK
app.post('/api/generate', upload.fields([
    { name: 'icon', maxCount: 1 },
    { name: 'splash', maxCount: 1 }
]), async (req, res) => {
    try {
        const {
            websiteUrl,
            appName,
            minSize,
            maxSize,
            packageName,
            versionName,
            versionCode,
            domainApi
        } = req.body;

        // 验证输入
        if (!websiteUrl || !appName || !req.files.icon || !req.files.splash) {
            return res.status(400).json({ error: '缺少必要的参数' });
        }

        // 验证包名格式（如果提供了）
        if (packageName && !/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(packageName)) {
            return res.status(400).json({ error: '包名格式不正确' });
        }

        // 生成任务ID
        const jobId = uuidv4();

        // 创建任务
        const job = {
            id: jobId,
            status: 'pending',
            progress: 0,
            logs: [{ message: '任务已创建,等待开始...', type: 'info' }],
            websiteUrl,
            appName,
            iconPath: req.files.icon[0].path,
            splashPath: req.files.splash[0].path,
            minSize: parseInt(minSize) || 10,
            maxSize: parseInt(maxSize) || 15,
            packageName: packageName || null,  // 自定义包名
            versionName: versionName || '1.0.0',  // 版本名
            versionCode: parseInt(versionCode) || 1,  // 版本代码
            domainApi: domainApi || null,  // 域名API
            createdAt: new Date()
        };
        
        buildJobs.set(jobId, job);
        
        // 异步开始构建
        startBuild(jobId).catch(error => {
            console.error(`Build error for job ${jobId}:`, error);
            const job = buildJobs.get(jobId);
            if (job) {
                job.status = 'failed';
                job.logs.push({ message: `构建失败: ${error.message}`, type: 'error' });
            }
        });
        
        res.json({ jobId, message: 'APK生成任务已启动' });
    } catch (error) {
        console.error('Error creating build job:', error);
        res.status(500).json({ error: error.message });
    }
});

// 查询构建状态
app.get('/api/status/:jobId', (req, res) => {
    const { jobId } = req.params;
    const job = buildJobs.get(jobId);
    
    if (!job) {
        return res.status(404).json({ error: '任务不存在' });
    }
    
    res.json({
        status: job.status,
        progress: job.progress,
        logs: job.logs
    });
});

// 下载APK
app.get('/api/download/:jobId', async (req, res) => {
    const { jobId } = req.params;
    const job = buildJobs.get(jobId);
    
    if (!job) {
        return res.status(404).json({ error: '任务不存在' });
    }
    
    if (job.status !== 'completed') {
        return res.status(400).json({ error: 'APK尚未构建完成' });
    }
    
    if (!job.apkPath) {
        return res.status(404).json({ error: 'APK文件不存在' });
    }
    
    try {
        const fileName = `${job.appName.replace(/[^a-zA-Z0-9]/g, '_')}.apk`;
        res.download(job.apkPath, fileName);
    } catch (error) {
        console.error('Error downloading APK:', error);
        res.status(500).json({ error: '下载失败' });
    }
});

// 配置服务(供APK调用)
app.get('/api/config/:appId', (req, res) => {
    const { appId } = req.params;
    
    // 这里可以从数据库读取配置
    // 现在先返回硬编码的配置
    const configs = new Map();
    
    // 查找配置
    const config = configs.get(appId) || {
        url: buildJobs.get(appId)?.websiteUrl || 'https://www.google.com'
    };
    
    res.json(config);
});

// ========== 构建逻辑 ==========

async function startBuild(jobId) {
    const job = buildJobs.get(jobId);
    if (!job) return;
    
    try {
        // 更新状态: 开始构建
        updateJobStatus(jobId, 'building', 10, '正在准备构建环境...');
        
        // 调用builder模块构建APK
        const result = await builder.buildAPK({
            jobId,
            websiteUrl: job.websiteUrl,
            appName: job.appName,
            iconPath: job.iconPath,
            splashPath: job.splashPath,
            minSize: job.minSize,
            maxSize: job.maxSize,
            packageName: job.packageName,
            versionName: job.versionName,
            versionCode: job.versionCode,
            domainApi: job.domainApi,
            onProgress: (progress, message) => {
                updateJobStatus(jobId, 'building', progress, message);
            }
        });
        
        // 构建完成
        job.status = 'completed';
        job.progress = 100;
        job.apkPath = result.apkPath;
        job.logs.push({ message: 'APK构建完成!', type: 'success' });
        
    } catch (error) {
        job.status = 'failed';
        job.logs.push({ message: `构建失败: ${error.message}`, type: 'error' });
        throw error;
    }
}

function updateJobStatus(jobId, status, progress, message) {
    const job = buildJobs.get(jobId);
    if (!job) return;
    
    job.status = status;
    job.progress = progress;
    if (message) {
        job.logs.push({ message, type: 'info' });
    }
}

// ========== 启动服务器 ==========

async function startServer() {
    await ensureDirectories();
    
    app.listen(PORT, () => {
        console.log(`
╔═══════════════════════════════════════════════════════╗
║                                                       ║
║   🚀 Web to APK Builder Server                       ║
║                                                       ║
║   Server running at: http://localhost:${PORT}        ║
║                                                       ║
║   访问 Web 界面:                                      ║
║   👉 http://localhost:${PORT}                        ║
║                                                       ║
╚═══════════════════════════════════════════════════════╝
        `);
    });
}

startServer().catch(error => {
    console.error('Failed to start server:', error);
    process.exit(1);
});
