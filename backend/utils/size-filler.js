const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

/**
 * 填充APK到指定大小范围
 * 使用 raw 资源目录和不可压缩的文件格式
 */
async function fillToSize(workDir, minSizeMB, maxSizeMB) {
    // 使用 raw 资源目录，这些文件不会被压缩
    const rawDir = path.join(workDir, 'app', 'src', 'main', 'res', 'raw');
    await fs.mkdir(rawDir, { recursive: true });

    // 计算目标大小 (取中间值)
    const targetSizeMB = (minSizeMB + maxSizeMB) / 2;
    const targetSizeBytes = targetSizeMB * 1024 * 1024;

    // 预估基础APK大小 (约3MB)
    const baseApkSize = 3 * 1024 * 1024;

    // 需要填充的大小
    let fillSize = targetSizeBytes - baseApkSize;

    if (fillSize <= 0) {
        console.log('APK大小已满足要求，无需填充');
        return;
    }

    console.log(`需要填充约 ${(fillSize / 1024 / 1024).toFixed(2)} MB`);

    // 生成填充文件，使用 .mp3 扩展名（不会被压缩）
    let fileIndex = 0;
    const chunkSize = 1024 * 1024; // 每个文件1MB

    while (fillSize > 0) {
        const currentChunkSize = Math.min(fillSize, chunkSize);
        const fillerData = generateRandomData(currentChunkSize);

        // 使用 .mp3 扩展名，Android 不会压缩这类文件
        // 文件名必须符合资源命名规则：小写字母、数字、下划线
        const fillerPath = path.join(rawDir, `filler_${fileIndex}.mp3`);
        await fs.writeFile(fillerPath, fillerData);

        fillSize -= currentChunkSize;
        fileIndex++;
    }

    console.log(`已生成 ${fileIndex} 个填充文件`);
}

/**
 * 生成不可压缩的随机数据
 * 每个块都使用不同的随机数据，确保无法被压缩
 */
function generateRandomData(size) {
    // 使用真正的随机数据，确保不可压缩
    // 每64KB使用不同的随机种子
    const chunkSize = 65536; // 64KB
    const chunks = Math.ceil(size / chunkSize);

    const buffers = [];
    for (let i = 0; i < chunks; i++) {
        const currentChunkSize = Math.min(chunkSize, size - i * chunkSize);
        // 每个块都生成新的随机数据
        buffers.push(crypto.randomBytes(currentChunkSize));
    }

    return Buffer.concat(buffers);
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
