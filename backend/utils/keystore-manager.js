/**
 * Keystore 管理模块
 * 按包名持久化存储签名文件，确保同一应用更新时使用相同签名
 */

const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

// 签名存储目录
const KEYSTORES_DIR = path.join(__dirname, '..', '..', 'keystores');

/**
 * 获取或创建应用的 keystore
 * @param {string} packageName - 应用包名
 * @returns {Promise<{keystorePath: string, keystorePassword: string, keyAlias: string, keyPassword: string}>}
 */
async function getOrCreateKeystore(packageName) {
    // 确保目录存在
    await fs.mkdir(KEYSTORES_DIR, { recursive: true });
    
    // 使用包名的哈希作为文件名（避免特殊字符问题）
    const packageHash = crypto.createHash('md5').update(packageName).digest('hex').substring(0, 12);
    const keystorePath = path.join(KEYSTORES_DIR, `${packageHash}.keystore`);
    const configPath = path.join(KEYSTORES_DIR, `${packageHash}.json`);
    
    try {
        // 检查是否已存在
        await fs.access(keystorePath);
        await fs.access(configPath);
        
        // 读取配置
        const config = JSON.parse(await fs.readFile(configPath, 'utf-8'));
        console.log(`使用已存在的签名: ${packageName}`);
        
        return {
            keystorePath,
            keystorePassword: config.keystorePassword,
            keyAlias: config.keyAlias,
            keyPassword: config.keyPassword
        };
    } catch (err) {
        // 不存在，需要创建新的
        console.log(`为 ${packageName} 创建新签名...`);
        return await createNewKeystore(packageName, keystorePath, configPath);
    }
}

/**
 * 创建新的 keystore
 */
async function createNewKeystore(packageName, keystorePath, configPath) {
    // 生成随机密码 - 使用相同的密码（PKCS12 不支持不同的 store/key 密码）
    const password = generatePassword(16);
    const keyAlias = 'app_key';

    // 保存配置（密码等信息）
    const config = {
        packageName,
        keystorePassword: password,
        keyAlias,
        keyPassword: password,  // 与 keystorePassword 相同
        createdAt: new Date().toISOString()
    };

    await fs.writeFile(configPath, JSON.stringify(config, null, 2));

    return {
        keystorePath,
        keystorePassword: password,
        keyAlias,
        keyPassword: password,  // 与 keystorePassword 相同
        isNew: true  // 标记需要生成 keystore 文件
    };
}

/**
 * 生成随机密码
 */
function generatePassword(length) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let password = '';
    const randomBytes = crypto.randomBytes(length);
    for (let i = 0; i < length; i++) {
        password += chars[randomBytes[i] % chars.length];
    }
    return password;
}

/**
 * 获取 keystore 目录路径
 */
function getKeystoresDir() {
    return KEYSTORES_DIR;
}

module.exports = {
    getOrCreateKeystore,
    getKeystoresDir
};

