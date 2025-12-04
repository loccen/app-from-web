const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

/**
 * 填充APK到指定大小范围
 */
async function fillToSize(workDir, minSizeMB, maxSizeMB) {
    const assetsDir = path.join(workDir, 'app', 'src', 'main', 'assets');
    await fs.mkdir(assetsDir, { recursive: true });
    
    // 计算目标大小 (取中间值)
    const targetSizeMB = (minSizeMB + maxSizeMB) / 2;
    const targetSizeBytes = targetSizeMB * 1024 * 1024;
    
    // 预估基础APK大小 (约2-3MB)
    const baseApkSize = 2.5 * 1024 * 1024;
    
    // 需要填充的大小
    let fillSize = targetSizeBytes - baseApkSize;
    
    if (fillSize <= 0) {
        console.log('APK大小已满足要求，无需填充');
        return;
    }
    
    console.log(`需要填充约 ${(fillSize / 1024 / 1024).toFixed(2)} MB`);
    
    // 生成填充文件
    let fileIndex = 0;
    const chunkSize = 1024 * 1024; // 每个文件1MB
    
    while (fillSize > 0) {
        const currentChunkSize = Math.min(fillSize, chunkSize);
        const fillerData = generateRandomData(currentChunkSize);
        
        const fillerPath = path.join(assetsDir, `filler_${fileIndex}.dat`);
        await fs.writeFile(fillerPath, fillerData);
        
        fillSize -= currentChunkSize;
        fileIndex++;
    }
    
    console.log(`已生成 ${fileIndex} 个填充文件`);
}

/**
 * 生成随机数据
 */
function generateRandomData(size) {
    // 生成随机数据可能比较耗时，这里使用重复模式来加速
    const blockSize = 4096;
    const block = crypto.randomBytes(blockSize);
    const blocks = Math.ceil(size / blockSize);
    
    const buffers = [];
    for (let i = 0; i < blocks; i++) {
        buffers.push(block);
    }
    
    const fullBuffer = Buffer.concat(buffers);
    return fullBuffer.slice(0, size);
}

/**
 * 获取目录大小
 */
async function getDirectorySize(dirPath) {
    let totalSize = 0;
    
    async function calculateSize(currentPath) {
        const stats = await fs.stat(currentPath);
        
        if (stats.isFile()) {
            totalSize += stats.size;
        } else if (stats.isDirectory()) {
            const entries = await fs.readdir(currentPath);
            for (const entry of entries) {
                await calculateSize(path.join(currentPath, entry));
            }
        }
    }
    
    await calculateSize(dirPath);
    return totalSize;
}

module.exports = {
    fillToSize,
    getDirectorySize
};
