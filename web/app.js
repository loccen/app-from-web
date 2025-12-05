// ========== 全局变量 ==========
let currentJobId = null;
let iconFile = null;
let splashFile = null;

// ========== DOM元素 ==========
const form = document.getElementById("apk-form");
const iconUploadArea = document.getElementById("icon-upload");
const splashUploadArea = document.getElementById("splash-upload");
const iconFileInput = document.getElementById("icon-file");
const splashFileInput = document.getElementById("splash-file");
const iconPreview = document.getElementById("icon-preview");
const splashPreview = document.getElementById("splash-preview");
const sizeMinSlider = document.getElementById("apk-size-min");
const sizeMaxSlider = document.getElementById("apk-size-max");
const sizeDisplay = document.getElementById("size-display");
const submitBtn = document.getElementById("submit-btn");
const statusCard = document.getElementById("status-card");
const statusBadge = document.getElementById("status-badge");
const progressFill = document.getElementById("progress-fill");
const statusLog = document.getElementById("status-log");
const downloadSection = document.getElementById("download-section");
const downloadBtn = document.getElementById("download-btn");

// ========== 文件上传处理 ==========

// 图标上传
iconUploadArea.addEventListener("click", () => iconFileInput.click());
iconFileInput.addEventListener("change", (e) =>
  handleFileSelect(e.target.files[0], "icon")
);

// 启动页上传
splashUploadArea.addEventListener("click", () => splashFileInput.click());
splashFileInput.addEventListener("change", (e) =>
  handleFileSelect(e.target.files[0], "splash")
);

// 拖拽上传 - 图标
setupDragAndDrop(iconUploadArea, (file) => handleFileSelect(file, "icon"));

// 拖拽上传 - 启动页
setupDragAndDrop(splashUploadArea, (file) => handleFileSelect(file, "splash"));

function setupDragAndDrop(element, onFileDropped) {
  element.addEventListener("dragover", (e) => {
    e.preventDefault();
    element.classList.add("dragover");
  });

  element.addEventListener("dragleave", () => {
    element.classList.remove("dragover");
  });

  element.addEventListener("drop", (e) => {
    e.preventDefault();
    element.classList.remove("dragover");

    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith("image/")) {
      onFileDropped(file);
    } else {
      showNotification("请上传图片文件（PNG或JPG）", "error");
    }
  });
}

function handleFileSelect(file, type) {
  if (!file) return;

  // 验证文件类型
  if (!file.type.startsWith("image/")) {
    showNotification("请上传图片文件（PNG或JPG）", "error");
    return;
  }

  // 验证文件大小（最大5MB）
  if (file.size > 5 * 1024 * 1024) {
    showNotification("图片文件不能超过5MB", "error");
    return;
  }

  // 存储文件
  if (type === "icon") {
    iconFile = file;
    showPreview(file, iconUploadArea, iconPreview);
  } else {
    splashFile = file;
    showPreview(file, splashUploadArea, splashPreview);
  }
}

function showPreview(file, uploadArea, previewElement) {
  const reader = new FileReader();
  reader.onload = (e) => {
    previewElement.innerHTML = `<img src="${e.target.result}" alt="预览">`;
    previewElement.classList.add("active");
    uploadArea.classList.add("has-file");
  };
  reader.readAsDataURL(file);
}

// ========== APK大小滑块 ==========
function updateSizeDisplay() {
  const min = parseInt(sizeMinSlider.value);
  const max = parseInt(sizeMaxSlider.value);

  // 确保最小值不大于最大值
  if (min > max) {
    sizeMinSlider.value = max;
    return;
  }

  sizeDisplay.textContent = `${min} MB - ${max} MB`;
}

sizeMinSlider.addEventListener("input", updateSizeDisplay);
sizeMaxSlider.addEventListener("input", updateSizeDisplay);

// ========== 高级配置折叠 ==========
const advancedToggle = document.getElementById("advanced-toggle");
const advancedContent = document.getElementById("advanced-content");

if (advancedToggle && advancedContent) {
  advancedToggle.addEventListener("click", () => {
    const isExpanded = advancedContent.style.display !== "none";
    advancedContent.style.display = isExpanded ? "none" : "block";
    advancedToggle.classList.toggle("expanded", !isExpanded);
  });
}

// ========== 表单提交 ==========
form.addEventListener("submit", async (e) => {
  e.preventDefault();

  // 验证表单
  const websiteUrl = document.getElementById("website-url").value;
  const appName = document.getElementById("app-name").value;

  if (!websiteUrl || !appName) {
    showNotification("请填写所有必填项", "error");
    return;
  }

  if (!iconFile || !splashFile) {
    showNotification("请上传应用图标和启动页", "error");
    return;
  }

  // 获取可选字段
  const packageName = document.getElementById("package-name").value.trim();
  const versionName = document.getElementById("version-name").value.trim();
  const versionCode = document.getElementById("version-code").value.trim();
  const domainApi = document.getElementById("domain-api").value.trim();

  // 验证包名格式（如果填写了）
  if (packageName && !/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(packageName)) {
    showNotification("包名格式不正确，如: com.example.myapp", "error");
    return;
  }

  // 准备表单数据
  const formData = new FormData();
  formData.append("websiteUrl", websiteUrl);
  formData.append("appName", appName);
  formData.append("icon", iconFile);
  formData.append("splash", splashFile);
  formData.append("minSize", sizeMinSlider.value);
  formData.append("maxSize", sizeMaxSlider.value);

  // 添加可选字段
  if (packageName) formData.append("packageName", packageName);
  if (versionName) formData.append("versionName", versionName);
  if (versionCode) formData.append("versionCode", versionCode);
  if (domainApi) formData.append("domainApi", domainApi);

  // 禁用提交按钮
  submitBtn.disabled = true;
  submitBtn.innerHTML = `
        <svg class="spinner" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor">
            <circle cx="12" cy="12" r="10" stroke-width="3" stroke-dasharray="50" stroke-linecap="round"/>
        </svg>
        <span>生成中...</span>
    `;

  try {
    // 发送请求
    const response = await fetch("/api/generate", {
      method: "POST",
      body: formData,
    });

    const data = await response.json();

    if (response.ok) {
      currentJobId = data.jobId;
      showStatusCard();
      startPolling();
    } else {
      throw new Error(data.error || "生成失败");
    }
  } catch (error) {
    console.error("Error:", error);
    showNotification(error.message || "生成APK失败，请重试", "error");
    resetSubmitButton();
  }
});

function resetSubmitButton() {
  submitBtn.disabled = false;
  submitBtn.innerHTML = `
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor">
            <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" stroke-width="2"/>
            <path d="M9 12l2 2 4-4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <span>生成APK</span>
    `;
}

// ========== 状态轮询 ==========
let pollingInterval = null;

function showStatusCard() {
  statusCard.style.display = "block";
  statusCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function startPolling() {
  // 清除之前的轮询
  if (pollingInterval) {
    clearInterval(pollingInterval);
  }

  // 开始轮询（每2秒一次）
  pollingInterval = setInterval(checkStatus, 2000);
  checkStatus(); // 立即检查一次
}

async function checkStatus() {
  if (!currentJobId) return;

  try {
    const response = await fetch(`/api/status/${currentJobId}`);
    const data = await response.json();

    updateStatusUI(data);

    // 如果完成或失败，停止轮询
    if (data.status === "completed" || data.status === "failed") {
      clearInterval(pollingInterval);
      pollingInterval = null;
      resetSubmitButton();

      if (data.status === "completed") {
        showDownloadButton();
      }
    }
  } catch (error) {
    console.error("Error checking status:", error);
  }
}

function updateStatusUI(data) {
  // 更新状态徽章
  statusBadge.textContent = getStatusText(data.status);
  statusBadge.className = `status-badge ${data.status}`;

  // 更新进度条
  progressFill.style.width = `${data.progress || 0}%`;

  // 更新日志
  if (data.logs && data.logs.length > 0) {
    statusLog.innerHTML = data.logs
      .map(
        (log) => `<div class="log-item ${log.type || ""}">${log.message}</div>`
      )
      .join("");
    statusLog.scrollTop = statusLog.scrollHeight;
  }
}

function getStatusText(status) {
  const statusMap = {
    pending: "等待中...",
    building: "构建中...",
    completed: "完成",
    failed: "失败",
  };
  return statusMap[status] || status;
}

function showDownloadButton() {
  downloadSection.style.display = "block";
  downloadBtn.onclick = () => {
    window.location.href = `/api/download/${currentJobId}`;
  };
}

// ========== 通知提示 ==========
function showNotification(message, type = "info") {
  // 创建通知元素
  const notification = document.createElement("div");
  notification.className = `notification ${type}`;
  notification.textContent = message;
  notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 1rem 1.5rem;
        background: ${type === "error" ? "#ef4444" : "#10b981"};
        color: white;
        border-radius: 0.5rem;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
        z-index: 1000;
        animation: slideInRight 0.3s ease;
    `;

  document.body.appendChild(notification);

  // 3秒后移除
  setTimeout(() => {
    notification.style.animation = "slideOutRight 0.3s ease";
    setTimeout(() => notification.remove(), 300);
  }, 3000);
}

// 添加动画样式
const style = document.createElement("style");
style.textContent = `
    @keyframes slideInRight {
        from {
            transform: translateX(400px);
            opacity: 0;
        }
        to {
            transform: translateX(0);
            opacity: 1;
        }
    }
    
    @keyframes slideOutRight {
        from {
            transform: translateX(0);
            opacity: 1;
        }
        to {
            transform: translateX(400px);
            opacity: 0;
        }
    }
    
    .spinner {
        animation: spin 1s linear infinite;
    }
    
    @keyframes spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
    }
`;
document.head.appendChild(style);
